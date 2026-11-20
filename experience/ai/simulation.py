"""Scenario-independent, in-memory office situation tools for AI development."""

import copy
from pathlib import Path

from .agent import NPCS, OfficeAgent, redact, tool
from .client import AgentError


def strings():
    return {'type': 'array', 'items': {'type': 'string'}, 'maxItems': 8}


WORLD_TOOLS = [
    tool('observe_context', '해당 NPC가 아는 시나리오 근거·역할·진행 기록을 조회한다.',
         {'npc': {'type': 'string', 'enum': sorted(NPCS)}}),
    tool('lookup_term', '현재 미션의 검수된 용어를 검색한다.', {'query': {'type': 'string'}}),
    tool('record_user_action', '사용자의 실제 행동/계획을 게임에 기록한다. 질문·가정·부정은 실행하지 않는다.', {
        'kind': {'type': 'string', 'enum': ['communicate', 'update_work', 'request_review',
                                           'plan', 'defer', 'report_issue', 'correct_message']},
        'target_npc': {'type': 'string', 'enum': sorted(NPCS) + ['none'],
                       'description': '사용자가 한 행동의 실제 수신자. 지금 채팅 상대와 다름. 고객·메일 수신자·다른 부서는 department'},
    }),
    tool('consult_npc', '기록된 행동에 관해 NPC가 다른 NPC에게 문의한다. 문의 전달과 정보 조회를 모의 실행한다.', {
        'from_npc': {'type': 'string', 'enum': sorted(NPCS)},
        'to_npc': {'type': 'string', 'enum': sorted(NPCS)},
        'question': {'type': 'string'},
    }),
    tool('assess_situation', '관찰과 시나리오를 비교한 해석을 기록한다. 확정 사실이 아닌 AI 판단으로 구분된다.', {
        'topic': {'type': 'string'}, 'finding': {'type': 'string'},
        'status': {'type': 'string', 'enum': ['uncertain', 'conflict', 'satisfied']},
        'source_ids': strings(), 'event_ids': strings(),
    }),
    tool('review_work', '검토 요청된 현재 작업을 시나리오 근거와 비교해 모의 검토한다. 실제 품질 인증이 아니다.', {
        'decision': {'type': 'string', 'enum': ['approved', 'needs_revision', 'uncertain']},
        'reason': {'type': 'string'}, 'source_ids': strings(),
    }),
]


class SimulationExecutor:
    tools = WORLD_TOOLS
    tool_names = {t['function']['name'] for t in WORLD_TOOLS}

    def __init__(self, mission, state, user_text):
        self.mission = mission
        self.state = copy.deepcopy(state)
        self.user_text = redact(user_text.strip())
        self.events = []
        self.seen_sources = set()
        self.action = None
        self.consultations = []
        self.read_roles = set()
        self.reviewed = False
        self.tool_errors = {}
        self.sources = {mission['id'] + ':message': mission['message']}
        self.sources.update({mission['id'] + ':condition:' + k: v for k, v in mission['clarifications'].items()})
        self.sources.update({mission['id'] + ':term:' + k: v for k, v in mission['terms'].items()})

    def context(self):
        # Full event history stays local; bound the model input independently of session length.
        work = copy.deepcopy(self.state['work'])
        if work['review']:
            work['review']['reason'] = work['review']['reason'][:400]
        assessments = copy.deepcopy(self.state['assessments'][-2:])
        for item in assessments:
            item['topic'] = item['topic'][:80]
            item['finding'] = item['finding'][:400]
        return {'work': work,
                'pending_review': self.state['pending_review'],
                'latest_plan': self.state['latest_plan'][:1000],
                'recent_events': [{k: e[k] for k in ('evidence_id', 'code', 'actor')}
                                  for e in self.state['events'][-8:]],
                'assessments': assessments}

    def next_tools(self):
        """Require the generic observe/evaluate/act cycle, without mission-specific branches."""
        names = self.tool_names
        force = None
        requester_only = False
        conflict_target = None
        if self.action and self.action['detail']['target_npc'] not in {'manager', 'none'}:
            if any(e['code'] == 'situation_assessed' and e['detail']['status'] == 'conflict' for e in self.events):
                conflict_target = self.action['detail']['target_npc']
        if self.tool_errors:
            names, force = set(self.tool_errors) & self.tool_names or self.tool_names, 'required'
        elif self.action and self.action['detail']['kind'] not in {'plan', 'defer'}:
            assessments = [e for e in self.events if e['code'] == 'situation_assessed']
            if 'manager' not in self.read_roles:
                names, force, requester_only = {'observe_context'}, 'required', True
            elif not assessments and not self.reviewed:
                names, force = {'assess_situation'}, 'required'
                if self.state['pending_review'] and self.state['work']['content']:
                    names.add('review_work')
            elif (self.action['detail']['target_npc'] not in {'manager', 'none'}
                  and any(e['detail']['status'] == 'conflict' for e in assessments)
                  and not self.consultations):
                names, force = {'consult_npc'}, 'required'
        elif not self.action:
            names = {'observe_context', 'lookup_term', 'record_user_action'}
        selected = [copy.deepcopy(t) for t in self.tools if t['function']['name'] in names]
        for t in selected:
            props = t['function']['parameters']['properties']
            if requester_only:
                props['npc']['enum'] = ['manager']
            if t['function']['name'] == 'consult_npc' and conflict_target and not self.consultations:
                props['from_npc']['enum'] = [conflict_target]
                props['to_npc']['enum'] = ['manager']
            for key, values in [('source_ids', self.seen_sources),
                                ('event_ids', {e['evidence_id'] for e in self.state['events']})]:
                if key in props and values:
                    props[key]['items']['enum'] = sorted(values)
        return selected, force or 'auto'

    def _event(self, code, actor, detail):
        event = {'evidence_id': f"{self.mission['id']}:event:{self.state['next_event']}",
                 'code': code, 'actor': actor, 'detail': copy.deepcopy(detail), 'simulated': True}
        self.state['next_event'] += 1
        self.state['events'].append(event)
        self.state['events'] = self.state['events'][-100:]
        self.events.append(event)
        return {**event, 'state': self.context()}

    def _observe(self, npc):
        self.read_roles.add(npc)
        ids = [self.mission['id'] + ':message']
        # manager denotes the mission's requester, whose actual name is the scenario speaker.
        if npc == 'manager':
            ids += [i for i in self.sources if ':condition:' in i]
        items = [{'evidence_id': i, 'value': self.sources[i]} for i in ids]
        self.seen_sources.update(ids)
        known_events = [e for e in self.state['events'] if e['actor'] == npc or
                        e['detail'].get('target_npc') == npc or npc == 'manager'][-4:]
        return {'npc': npc, 'name': self.mission['speaker'] if npc == 'manager' else npc,
                'items': items, 'known_events': copy.deepcopy(known_events),
                'work': copy.deepcopy(self.state['work']) if npc == 'manager' else None,
                'limits': '자료에 없는 사내 규정, 실제 시각, 외부 사건은 알 수 없음'}

    def execute(self, name, args):
        result = self._dispatch(name, args)
        if 'error' in result:
            self.tool_errors[name] = result['error']
        else:
            self.tool_errors.pop(name, None)
        return result

    def _dispatch(self, name, args):
        definition = next((t['function']['parameters'] for t in self.tools if t['function']['name'] == name), None)
        if not definition or not isinstance(args, dict) or set(args) != set(definition['properties']):
            return {'error': '허용된 도구의 모든 인자를 정확히 입력하세요.'}
        for key, spec in definition['properties'].items():
            value = args[key]
            if spec['type'] == 'string':
                if not isinstance(value, str) or len(value) > 2000 or ('enum' in spec and value not in spec['enum']):
                    return {'error': '문자열 인자나 선택값이 올바르지 않습니다.'}
            elif not isinstance(value, list) or len(value) > 8 or any(not isinstance(i, str) for i in value):
                return {'error': '근거 ID는 8개 이내 문자열 목록이어야 합니다.'}
        if name == 'observe_context':
            return self._observe(args['npc'])
        if name == 'lookup_term':
            query = args['query'].strip().casefold()
            items = [{'evidence_id': i, 'term': i.split(':term:')[1], 'definition': v}
                     for i, v in self.sources.items() if ':term:' in i and query and query in i.split(':term:')[1].casefold()]
            self.seen_sources.update(i['evidence_id'] for i in items)
            return {'found': bool(items), 'items': items}
        if name == 'record_user_action':
            return self._record(args)
        if name == 'consult_npc':
            if not self.action or len(self.consultations) >= 2 or args['from_npc'] == args['to_npc']:
                return {'error': '행동 기록 뒤 서로 다른 NPC에게 최대 두 번 문의할 수 있습니다.'}
            if not args['question'].strip():
                return {'error': '확인할 질문을 입력하세요.'}
            context = self._observe(args['to_npc'])
            event = self._event('npc_consulted', args['from_npc'],
                                {**args, 'target_npc': args['to_npc'], 'status': 'question_delivered_context_retrieved'})
            self.consultations.append((args['from_npc'], args['to_npc']))
            # The coordinator may use the answer; the questioner does not acquire unrelated facts.
            return {**event, 'answer_context': context, 'items': context['items']}
        if name == 'assess_situation':
            if not args['finding'].strip() or not args['topic'].strip():
                return {'error': '판단 주제와 관찰한 내용을 입력하세요.'}
            if not args['source_ids'] or not set(args['source_ids']) <= self.seen_sources:
                return {'error': '먼저 조회한 시나리오 근거 ID를 사용하세요.', 'available_source_ids': sorted(self.seen_sources)}
            event_ids = {e['evidence_id'] for e in self.state['events']}
            if not args['event_ids'] or not set(args['event_ids']) <= event_ids:
                return {'error': '실제로 기록된 행동·문의 ID를 사용하세요.', 'available_event_ids': sorted(event_ids)}
            if len([e for e in self.events if e['code'] == 'situation_assessed']) >= 2:
                return {'error': '한 턴의 상황 평가는 두 개 이내로 제한합니다.'}
            assessment = {**args, 'provenance': 'model_interpretation'}
            self.state['assessments'] = (self.state['assessments'] + [assessment])[-10:]
            return self._event('situation_assessed', 'coordinator', assessment)
        if name == 'review_work':
            work = self.state['work']
            if not self.state['pending_review'] or not work['content'] or self.reviewed:
                return {'error': '내용이 있는 현재 작업에 대한 미처리 검토 요청이 필요합니다.'}
            scope_id = self.mission['id'] + ':condition:scope'
            required = {scope_id if scope_id in self.sources else self.mission['id'] + ':message'}
            if not required <= set(args['source_ids']) or not set(args['source_ids']) <= self.seen_sources:
                return {'error': '요청자의 작업 범위 근거를 먼저 조회하고 검토에 포함하세요.'}
            self.reviewed = True
            work['review'] = {'version': work['version'], **args, 'simulated': True}
            self.state['pending_review'] = args['decision'] == 'uncertain'
            return self._event('work_reviewed', 'manager', work['review'])
        return {'error': '지원하지 않는 도구입니다.'}

    def _record(self, args):
        if self.action:
            return {'error': '한 입력에서 사용자 행동은 하나만 기록합니다. 이어지는 NPC 확인은 별도 도구로 하세요.'}
        # The model classifies the action; Python attaches the original input verbatim.
        # This avoids fabricated recipients/content and repeated transcription mistakes.
        content = self.user_text
        if args['kind'] in {'communicate', 'correct_message'} and args['target_npc'] == 'none':
            return {'error': '수신 대상이 모호하면 실행하지 말고 사용자에게 먼저 확인하세요.'}
        kind = args['kind']
        if kind == 'update_work':
            self.state['work'] = {'content': content, 'version': self.state['work']['version'] + 1, 'review': None}
            self.state['pending_review'] = False
        elif kind == 'request_review':
            self.state['pending_review'] = True
        elif kind == 'plan':
            self.state['latest_plan'] = content
        # A communication remains a communication: it neither creates a document nor approves one.
        detail = {**args, 'content': content,
                  'work_version': self.state['work']['version'],
                  'review': copy.deepcopy(self.state['work']['review'])}
        result = self._event('user_' + kind, 'user', detail)
        self.action = result
        return {**result, 'next_required': 'reassess_against_mission' if kind not in {'plan', 'defer'} else 'respond'}

    def validate_response(self, result):
        if self.tool_errors:
            raise AgentError('실패한 도구 요청을 수정하고 실행 결과로 답하세요: ' + str(self.tool_errors))
        if result['proposed_actions']:
            raise AgentError('모의 모드의 proposed_actions는 빈 배열입니다. 실행은 도구로만 합니다.')
        if self.action and self.action['evidence_id'] not in result['evidence_ids']:
            raise AgentError('이번 사용자 행동의 evidence_id를 포함하세요.')
        roles = {m['npc'] for m in result['messages']}
        if self.action and self.action['detail']['kind'] not in {'plan', 'defer'}:
            assessments = [e for e in self.events if e['code'] == 'situation_assessed'
                           and self.action['evidence_id'] in e['detail']['event_ids']]
            reviewed = any(e['code'] == 'work_reviewed' for e in self.events)
            if not assessments and not reviewed:
                raise AgentError('행동 기록만 하고 끝낼 수 없습니다. observe_context로 조건을 읽고 '
                                 'assess_situation으로 이번 행동을 평가하거나 요청된 작업을 review_work로 검토하세요.')
            target = self.action['detail']['target_npc']
            if target in NPCS and target not in roles:
                raise AgentError('행동을 전달받은 ' + target + ' NPC의 반응을 포함하세요.')
            if target not in {'manager', 'none'} and any(e['detail']['status'] == 'conflict' for e in assessments):
                if not self.consultations:
                    raise AgentError('외부 상대에게 전달된 행동이 업무 조건과 상충합니다. '
                                     'consult_npc로 상대방이 요청자에게 확인한 결과를 얻어 진행하세요.')
        for sender, recipient in self.consultations:
            if not {sender, recipient} <= roles:
                raise AgentError('실제 문의한 두 NPC의 질문과 확인 결과를 대사에 모두 포함하세요.')


class SimulationSession:
    def __init__(self, client, scenario_path=None, mission_id='mission-01'):
        self.agent = OfficeAgent(client, scenario_path, mission_id)
        # Use a dedicated coordinator prompt; avoid layering conflicting chat-only instructions.
        self.agent.instructions = (Path(__file__).parent / 'prompts/situation.txt').read_text(encoding='utf-8')
        self.state = {'work': {'content': '', 'version': 0, 'review': None}, 'pending_review': False,
                      'latest_plan': '', 'events': [], 'assessments': [], 'next_event': 1}

    @property
    def mission(self):
        return self.agent.mission

    def respond(self, text, npc='manager'):
        if not isinstance(text, str) or not text.strip():
            raise AgentError('메시지를 입력하세요.')
        executor = SimulationExecutor(self.mission, self.state, text)
        self.agent.action_executor = executor
        try:
            result = self.agent.respond(text, npc, executor.context())
        finally:
            self.agent.action_executor = None
        self.state = executor.state
        return {**result, 'simulated_events': executor.events, 'simulation_state': copy.deepcopy(self.state)}
