"""Standalone coordinator with bounded read-only tools and action proposals."""

import copy
import json
import re
from pathlib import Path

from .client import AgentError
from .behavior import with_behavior_rules, with_npc_roles

ROOT = Path(__file__).resolve().parents[2]
NPCS = {'manager', 'coworker', 'department'}
ACTIONS = {'confirm_deadline', 'confirm_recipient', 'check_approval', 'request_manager_review'}
FOCUS = {'meaning', 'time', 'sequence', 'recipient', 'scope', 'unknown', 'off_topic'}


def redact(text):
    text = re.sub(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}', '[이메일]', text)
    text = re.sub(r'(?<!\d)01[016789][- .]?\d{3,4}[- .]?\d{4}(?!\d)', '[전화번호]', text)
    return text


def load_mission(path, mission_id):
    data = json.loads(Path(path).read_text(encoding='utf-8-sig'))
    matches = [m for day in data['days'] for m in day['missions'] if m['id'] == mission_id]
    if len(matches) != 1:
        raise AgentError('미션 ID를 찾을 수 없거나 중복돼 있어요.')
    mission = matches[0]
    # Deliberately create a public input view; choices and follow_up stay local.
    return {
        'id': mission['id'], 'version': data['version'], 'company': data['company'],
        'speaker': mission['speaker'], 'message': mission['message'], 'goal': mission['goal'],
        'terms': copy.deepcopy(mission['terms']),
        'clarifications': copy.deepcopy(mission['clarifications']),
    }


def tool(name, description, properties):
    return {'type': 'function', 'function': {
        'name': name, 'description': description,
        'parameters': {'type': 'object', 'properties': properties,
                       'required': list(properties), 'additionalProperties': False},
    }}


TOOLS = [
    tool('get_current_context', '현재 미션 원문과 서버가 확인한 행동 상태 조회', {}),
    tool('lookup_term', '현재 미션에 등록된 용어 검색. 이름 일부도 가능',
         {'query': {'type': 'string'}}),
    tool('get_condition', '가상 회사의 조건 조회. NPC별 접근 가능 범위 적용',
         {'topic': {'type': 'string', 'enum': ['deadline', 'approver', 'recipient', 'scope']}}),
]


class OfficeAgent:
    def __init__(self, client, scenario_path=None, mission_id='mission-01', action_executor=None, *, mission=None):
        self.client = client
        self.mission = mission if mission is not None else load_mission(scenario_path or ROOT / 'scenarios/office_language_v1.json', mission_id)
        self.instructions = (Path(__file__).parent / 'prompts/coordinator.txt').read_text(encoding='utf-8')
        self.turns = []
        self.evidence = set()
        self.action_executor = action_executor

    def _execute(self, name, args, npc, state):
        m = self.mission
        if self.action_executor is not None:
            return self.action_executor.execute(name, args)
        if not isinstance(args, dict):
            return {'error': '인자는 JSON 객체여야 합니다.'}
        if name == 'get_current_context' and not args:
            return {'evidence_id': m['id'] + ':message', 'message': m['message'],
                    'goal': m['goal'], 'state': state}
        if name == 'lookup_term' and set(args) == {'query'} and isinstance(args['query'], str):
            query = args['query'].strip().casefold()
            if not query:
                return {'found': False, 'items': []}
            items = [{'evidence_id': m['id'] + ':term:' + term, 'term': term, 'definition': definition}
                     for term, definition in m['terms'].items() if query in term.casefold()]
            return {'found': bool(items), 'items': items}
        if name == 'get_condition' and set(args) == {'topic'}:
            topic = args['topic']
            supported = {'deadline', 'approver', 'recipient', 'scope'}
            if not isinstance(topic, str) or topic not in supported:
                return {'available': False, 'reason': '지원하지 않는 조회 항목입니다. 업무 순서는 미션 원문에서 확인하세요.',
                        'supported_topics': sorted(supported)}
            allowed = {'manager': {'deadline', 'approver', 'recipient', 'scope'},
                       'coworker': set(), 'department': {'recipient', 'scope'}}
            if topic not in allowed[npc]:
                return {'available': False, 'reason': '이 NPC에게 확인 권한이 없는 조건입니다. 팀장에게 확인하세요.'}
            value = m['clarifications'].get(topic)
            if value:
                return {'evidence_id': m['id'] + ':condition:' + topic, 'value': value}
            return {'available': False, 'reason': '현재 자료에 정의되지 않은 조건입니다.'}
        return {'error': '허용되지 않은 도구 또는 인자입니다.'}

    @staticmethod
    def _validate(result, evidence, npc):
        if not isinstance(result, dict) or set(result) != {'messages', 'focus', 'evidence_ids', 'proposed_actions'}:
            raise AgentError('AI 출력 필드가 올바르지 않아요. 다시 시도하세요.')
        messages = result['messages']
        if not isinstance(messages, list) or not 1 <= len(messages) <= 3:
            raise AgentError('NPC 메시지 개수가 올바르지 않아요.')
        for message in messages:
            if (not isinstance(message, dict) or set(message) != {'npc', 'text'}
                    or not isinstance(message['npc'], str) or message['npc'] not in NPCS or not isinstance(message['text'], str)
                    or not 1 <= len(message['text'].strip()) <= 1500):
                raise AgentError('NPC 메시지 형식이 올바르지 않아요.')
        if npc is not None and messages[0]['npc'] != npc:
            raise AgentError('첫 메시지의 npc는 ' + npc + '여야 합니다. 현재 값은 ' + messages[0]['npc'] + '입니다.')
        if not isinstance(result['focus'], str) or result['focus'] not in FOCUS:
            raise AgentError('focus는 meaning/time/sequence/recipient/scope/unknown/off_topic 중 하나여야 합니다.')
        ids = result['evidence_ids']
        if not isinstance(ids, list) or any(not isinstance(i, str) or i not in evidence for i in ids):
            raise AgentError('조회 기록에 없는 근거가 포함돼 있어요.')
        actions = result['proposed_actions']
        if not isinstance(actions, list) or len(actions) > 1:
            raise AgentError('후속 행동 형식이 올바르지 않아요.')
        for action in actions:
            if (not isinstance(action, dict) or set(action) != {'type', 'reason'}
                    or not isinstance(action['type'], str) or action['type'] not in ACTIONS or not isinstance(action['reason'], str)
                    or not 1 <= len(action['reason']) <= 500):
                raise AgentError('허용되지 않은 후속 행동 요청입니다.')
        return result

    def respond(self, text, npc='manager', state=None):
        if not isinstance(npc, str) or npc not in NPCS or not isinstance(text, str) or not 1 <= len(text.strip()) <= 2000:
            raise AgentError('NPC와 1~2000자의 메시지를 입력하세요.')
        state = copy.deepcopy(state or {})
        if not isinstance(state, dict) or len(json.dumps(state, ensure_ascii=False)) > 8000:
            raise AgentError('현재 상태는 8000자 이내 JSON 객체여야 합니다.')
        # State comes from a trusted caller, never from model output or chat text.
        safe_state = json.loads(redact(json.dumps(state, ensure_ascii=False)))
        context = {'mission_id': self.mission['id'], 'version': self.mission['version'],
                   'company': self.mission['company'], 'speaker': self.mission['speaker'],
                   'message': self.mission['message'], 'goal': self.mission['goal'],
                   'message_evidence_id': self.mission['id'] + ':message',
                   'available_evidence_ids': sorted(self.evidence | {self.mission['id'] + ':message'}),
                   'requested_npc': npc, 'state': safe_state}
        messages = [{'role': 'system', 'content': with_behavior_rules(with_npc_roles(self.instructions)) + '\n현재 서버 문맥 JSON\n' + json.dumps(context, ensure_ascii=False)}]
        for turn in self.turns[-6:]:
            messages.extend(copy.deepcopy(turn))
        current = [{'role': 'user', 'content': redact(text.strip())}]
        evidence = set(self.evidence)
        evidence.add(self.mission['id'] + ':message')
        trace = []
        repaired = False
        for _ in range(9 if self.action_executor else 5):
            if self.action_executor:
                tools, choice = self.action_executor.next_tools()
                answer = self.client.complete(messages + current, tools, tool_choice=choice)
            else:
                answer = self.client.complete(messages + current, TOOLS)
            calls = answer.get('tool_calls')
            if calls:
                if not isinstance(calls, list) or len(calls) > 4:
                    raise AgentError('AI 도구 요청 한도를 초과했어요.')
                current.append(answer)
                for call in calls:
                    try:
                        name = call['function']['name']
                        args = json.loads(call['function']['arguments'])
                        call_id = call['id']
                    except (KeyError, ValueError, TypeError):
                        raise AgentError('AI 도구 요청 형식이 올바르지 않아요.') from None
                    output = self._execute(name, args, npc, safe_state)
                    if 'evidence_id' in output:
                        evidence.add(output['evidence_id'])
                    evidence.update(item['evidence_id'] for item in output.get('items', []))
                    trace.append({'tool': name, 'arguments': args, 'result': output})
                    current.append({'role': 'tool', 'tool_call_id': call_id,
                                    'content': json.dumps(output, ensure_ascii=False)})
                continue
            passive = (not self.action_executor or not self.action_executor.action
                       or self.action_executor.action['detail']['kind'] in {'plan', 'defer'})
            expected_npc = npc if passive else None
            try:
                result = json.loads(answer.get('content') or '')
                self._validate(result, evidence, expected_npc)
                if self.action_executor:
                    self.action_executor.validate_response(result)
            except (ValueError, TypeError, AgentError) as exc:
                if repaired:
                    raise AgentError('AI 응답 검증이 재요청 후에도 실패했어요. 다시 시도하세요.') from None
                repaired = True
                current.append({'role': 'assistant', 'content': answer.get('content') or '{}'})
                first_rule = ('첫 메시지의 npc는 반드시 ' + expected_npc + '여야 합니다. 다른 역할로 바꾸지 마세요. '
                              if expected_npc else '사건에 맞는 NPC 순서로 답하세요. ')
                current.append({'role': 'user', 'content': '출력 형식을 다시 확인하세요. ' + first_rule +
                                '필드는 정확히 messages, focus, evidence_ids, proposed_actions 네 개여야 합니다. '
                                '후속 요청이 없으면 proposed_actions를 생략하지 말고 []로 넣으세요. '
                                'focus는 meaning/time/sequence/recipient/scope/unknown/off_topic 중 하나입니다. '
                                'evidence_ids는 실제 조회한 ID만, proposed_actions는 허용된 요청만 포함하세요. '
                                '현재 사용 가능한 evidence_ids: ' + json.dumps(sorted(evidence), ensure_ascii=False) + '. '
                                '검증 오류: ' + str(exc) + ' JSON만 반환하세요.'})
                continue
            current.append({'role': 'assistant', 'content': json.dumps(result, ensure_ascii=False)})
            self.turns = (self.turns + [current])[-6:]
            self.evidence = evidence
            return {**result, 'mission_id': self.mission['id'], 'tool_trace': trace}
        raise AgentError('조회가 반복되어 중단했어요. 질문을 구체화해 다시 시도하세요.')
