"""Recipient feedback generation only. Does not send mail or update game state."""

import argparse
import copy
import hashlib
import json
from pathlib import Path

from .agent import ROOT, redact, tool
from .client import AgentError, ModelClient
from .behavior import with_behavior_rules


NEXT = {'accepted': 'report_to_manager', 'revision_required': 'revise_and_resubmit',
        'wrong_recipient': 'confirm_recipient', 'approval_required': 'request_manager_review',
        'needs_information': 'provide_missing_information'}

EVALUATE = tool('evaluate_submission', '업무 지시와 실제 제공된 결과물을 비교한 모의 평가', {
    'checks': {'type': 'array', 'minItems': 1, 'maxItems': 8, 'items': {
        'type': 'object', 'additionalProperties': False,
        'properties': {
            'requirement_id': {'type': 'string'},
            'requirement_quote': {'type': 'string', 'description': '제공된 지시/평가 기준의 연속된 원문 인용'},
            'status': {'type': 'string', 'enum': ['met', 'missing', 'unknown']},
            'evidence': {'type': 'string', 'description': '결과물 본문/메일에서 인용. 충족이면 필수, 없는 내용은 빈 문자열'},
            'reason': {'type': 'string'},
        },
        'required': ['requirement_id', 'requirement_quote', 'status', 'evidence', 'reason'],
    }},
})


def text(value, label, limit, allow_empty=False):
    if not isinstance(value, str) or len(value) > limit or (not allow_empty and not value.strip()):
        raise AgentError(label + '의 형식이나 길이를 확인하세요.')
    return value.strip()


def person(value):
    if not isinstance(value, dict):
        raise AgentError('수신자는 id와 name을 가진 객체여야 합니다.')
    return {'id': text(value.get('id'), '수신자 ID', 100),
            'name': text(value.get('name'), '수신자 이름', 100)}


def prepare(context):
    if not isinstance(context, dict):
        raise AgentError('수신자 피드백 입력은 JSON 객체여야 합니다.')
    c = {'mission_id': text(context.get('mission_id'), '미션 ID', 100),
         'instruction': text(context.get('instruction'), '업무 지시', 4000),
         'recipient': person(context.get('recipient'))}
    expected = context.get('expected_recipients')
    if not isinstance(expected, list) or len(expected) > 10:
        raise AgentError('expected_recipients에 서버가 확인한 수신자 목록을 넣으세요. 미확인이면 빈 목록입니다.')
    c['expected_recipients'] = [person(p) for p in expected]
    submission = context.get('submission')
    if not isinstance(submission, dict):
        raise AgentError('submission에 보낸 결과물을 넣으세요.')
    c['submission'] = {
        'id': text(submission.get('id'), '발송 기록 ID', 100),
        'version': text(submission.get('version', ''), '결과물 버전', 100, True),
        'subject': text(submission.get('subject', ''), '메일 제목', 200, True),
        'body': text(submission.get('body', ''), '메일 본문', 8000, True),
        'artifact_text': text(submission.get('artifact_text', ''), '실제 결과물 텍스트', 8000, True),
    }
    approval = context.get('approval', {})
    if not isinstance(approval, dict):
        raise AgentError('approval은 서버가 확인한 승인 상태 객체여야 합니다.')
    required = approval.get('required')
    status = approval.get('status', 'unknown')
    if required is not None and type(required) is not bool:
        raise AgentError('approval.required는 true/false 또는 null이어야 합니다.')
    if not isinstance(status, str) or status not in {'approved', 'pending', 'rejected', 'unknown', 'not_required'}:
        raise AgentError('approval.status를 확인하세요.')
    c['approval'] = {'required': required, 'status': status,
                     'approved_version': text(approval.get('approved_version', ''), '승인 버전', 100, True)}
    requirements = context.get('requirements', [])
    if not isinstance(requirements, list) or len(requirements) > 8:
        raise AgentError('평가 기준은 8개 이내 목록이어야 합니다.')
    c['requirements'] = []
    for r in requirements:
        if not isinstance(r, dict):
            raise AgentError('각 평가 기준에는 id와 description이 필요합니다.')
        c['requirements'].append({'id': text(r.get('id'), '평가 기준 ID', 100),
                                  'description': text(r.get('description'), '평가 기준', 500)})
    ids = [r['id'] for r in c['requirements']]
    if len(set(ids)) != len(ids):
        raise AgentError('평가 기준 ID는 중복될 수 없습니다.')
    # Whitelist fields before redaction. Do not send unrelated session/history/secret data.
    return c


class RecipientFeedbackAgent:
    def __init__(self, client=None):
        self.client = client

    def _ask(self, instructions, payload, definition, validate):
        client = self.client or ModelClient.from_env()
        messages = [{'role': 'system', 'content': with_behavior_rules(instructions) + '\n지정된 도구의 JSON 인자로만 응답하세요.'},
                    {'role': 'user', 'content': json.dumps(payload, ensure_ascii=False)}]
        for attempt in range(2):
            answer = client.complete(messages, [definition], tool_choice='required')
            try:
                calls = answer.get('tool_calls', [])
                if len(calls) != 1 or calls[0]['function']['name'] != definition['function']['name']:
                    raise AgentError('지정된 도구 하나로 구조화된 응답을 반환하세요.')
                value = json.loads(calls[0]['function']['arguments'])
                validate(value)
                return value
            except (ValueError, KeyError, TypeError, AgentError) as exc:
                if attempt:
                    raise AgentError('수신자 피드백 검증에 실패했습니다. 상태는 변경하지 않았습니다.') from None
                # Restart a failed generation with precise feedback; no unmatched tool messages.
                messages = messages[:2] + [{'role': 'user', 'content': '이전 응답의 검증 오류: ' + str(exc) +
                                           ' 제공된 원문과 규격에 맞춰 다시 반환하세요.'}]

    @staticmethod
    def _validate_checks(value, c):
        if not isinstance(value, dict) or set(value) != {'checks'}:
            raise AgentError('checks 목록만 반환하세요.')
        checks = value['checks']
        if not isinstance(checks, list) or not 1 <= len(checks) <= 8:
            raise AgentError('평가 항목은 1~8개여야 합니다.')
        expected = {r['id']: r['description'] for r in c['requirements']}
        seen = set()
        for check in checks:
            if not isinstance(check, dict) or set(check) != {'requirement_id', 'requirement_quote', 'status', 'evidence', 'reason'}:
                raise AgentError('평가 항목 필드를 확인하세요.')
            rid = text(check['requirement_id'], '평가 항목 ID', 100)
            if rid in seen or (expected and rid not in expected):
                raise AgentError('알려진 평가 기준을 중복 없이 모두 평가하세요.')
            seen.add(rid)
            quote = text(check['requirement_quote'], '요구사항 인용', 500)
            if quote not in (expected[rid] if expected else c['instruction']):
                raise AgentError('요구사항 인용은 지시/평가 기준에 실제 있는 연속된 원문이어야 합니다.')
            if not isinstance(check['status'], str) or check['status'] not in {'met', 'missing', 'unknown'}:
                raise AgentError('평가 상태는 met/missing/unknown 중 하나입니다.')
            evidence = text(check['evidence'], '결과물 인용', 1000, True)
            if evidence and not any(evidence in c['submission'][f] for f in ('body', 'artifact_text')):
                raise AgentError('결과물 인용을 만들어내지 마세요. 본문/실제 결과물의 원문이어야 합니다.')
            if check['status'] == 'met' and not evidence:
                raise AgentError('충족 판단에는 결과물의 실제 근거 인용이 필요합니다.')
            text(check['reason'], '평가 이유', 500)
        if expected and seen != set(expected):
            raise AgentError('제공된 평가 기준을 빠짐없이 평가하세요.')

    def reply(self, context):
        original = prepare(context)
        c = json.loads(redact(json.dumps(original, ensure_ascii=False)))
        checks = []
        # Compare trusted identities before redaction; different email IDs must not collapse.
        recipient_ids = {p['id'] for p in original['expected_recipients']}
        approval, submission = original['approval'], original['submission']
        if not recipient_ids:
            status, basis = 'needs_information', 'missing_recipient_context'
        elif original['recipient']['id'] not in recipient_ids:
            status, basis = 'wrong_recipient', 'recipient_record'
        elif approval['required'] is None:
            status, basis = 'needs_information', 'missing_approval_requirement'
        elif approval['required'] and (approval['status'] != 'approved' or not submission['version']
                                      or approval['approved_version'] != submission['version']):
            status, basis = 'approval_required', 'approval_record'
        elif not submission['body'] and not submission['artifact_text']:
            status, basis = 'needs_information', 'missing_submission_content'
        else:
            instructions = (Path(__file__).parent / 'prompts/recipient_review.txt').read_text(encoding='utf-8')
            value = self._ask(instructions, c, EVALUATE, lambda v: self._validate_checks(v, c))
            checks = value['checks']
            states = {check['status'] for check in checks}
            status = 'revision_required' if 'missing' in states else ('needs_information' if 'unknown' in states else 'accepted')
            basis = 'model_review'
        compose = tool('compose_recipient_feedback', '현재 수신자가 보낼 메신저 회신 초안 생성', {
            'status': {'type': 'string', 'enum': [status]}, 'reply': {'type': 'string'},
        })
        def validate_reply(value):
            if not isinstance(value, dict) or set(value) != {'status', 'reply'} or value['status'] != status:
                raise AgentError('서버 정보로 결정한 status를 바꾸지 말고 status/reply만 반환하세요.')
            text(value['reply'], '수신자 메시지', 1200)
        instructions = (Path(__file__).parent / 'prompts/recipient_reply.txt').read_text(encoding='utf-8')
        message = self._ask(instructions, {'context': c, 'status': status, 'basis': basis,
                                         'checks': checks, 'next_action': NEXT[status]}, compose, validate_reply)
        identity = [original['mission_id'], original['submission']['id'],
                    original['submission']['version'], original['recipient']['id']]
        digest = hashlib.sha256(json.dumps(identity, ensure_ascii=False).encode()).hexdigest()[:24]
        return {'event_key': 'recipient-feedback:' + digest, 'mission_id': original['mission_id'],
                'submission_id': original['submission']['id'], 'sender': copy.deepcopy(original['recipient']),
                'channel': 'messenger', 'status': status, 'reply': message['reply'].strip(),
                'understood': status == 'accepted', 'next_action': NEXT[status],
                'checks': checks, 'basis': basis}


def main():
    from dotenv import load_dotenv
    parser = argparse.ArgumentParser(description='수신자 피드백 AI 독립 테스트 (실제 발송 없음)')
    parser.add_argument('--context', type=Path, default=Path(__file__).parent / 'examples/recipient_feedback.json')
    args = parser.parse_args()
    load_dotenv(ROOT / '.env')
    try:
        context = json.loads(args.context.read_text(encoding='utf-8-sig'))
        print(json.dumps(RecipientFeedbackAgent().reply(context), ensure_ascii=False, indent=2))
    except (AgentError, OSError, ValueError) as exc:
        print(str(exc) if isinstance(exc, AgentError) else '입력 JSON 경로와 형식을 확인하세요.')
        raise SystemExit(1)


if __name__ == '__main__':
    main()
