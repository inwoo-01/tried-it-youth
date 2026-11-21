import json
import unittest
from pathlib import Path

from .agent import OfficeAgent
from .behavior import NPC_ROLES_PATH, POLICY_PATH, with_behavior_rules
from .recipient_feedback import RecipientFeedbackAgent
from .simulation import SimulationSession
from .test_agent import FakeClient
from .test_recipient_feedback import compose, output


def reply(npc='manager', message='확인했습니다.'):
    return {'role': 'assistant', 'content': json.dumps({
        'messages': [{'npc': npc, 'text': message}], 'focus': 'unknown',
        'evidence_ids': [], 'proposed_actions': [],
    }, ensure_ascii=False)}


class BehaviorTests(unittest.TestCase):
    def assert_policy(self, requests):
        policy = POLICY_PATH.read_text(encoding='utf-8-sig').strip()
        self.assertTrue(requests)
        for messages in requests:
            self.assertEqual(messages[0]['role'], 'system')
            self.assertTrue(messages[0]['content'].startswith(policy))
            self.assertEqual(messages[0]['content'].count(policy), 1)

    def test_shared_rules_preserve_role_and_json_instructions(self):
        prompt = with_behavior_rules('TEST_ROLE: JSON only')
        self.assertTrue(prompt.startswith(POLICY_PATH.read_text(encoding='utf-8-sig').strip()))
        self.assertIn('TEST_ROLE: JSON only', prompt)

    def test_every_office_npc_gets_common_rules(self):
        for npc in ('manager', 'coworker', 'department'):
            with self.subTest(npc=npc):
                client = FakeClient([reply(npc)])
                OfficeAgent(client).respond('안녕하세요', npc=npc)
                self.assert_policy(client.requests)
                self.assertIn(NPC_ROLES_PATH.read_text(encoding='utf-8-sig').strip(), client.requests[0][0]['content'])

    def test_simulation_prompt_replacement_cannot_remove_common_rules(self):
        client = FakeClient([reply()])
        session = SimulationSession(client)
        session.respond('안녕하세요')
        self.assert_policy(client.requests)
        role_prompt = (Path(__file__).parent / 'prompts/situation.txt').read_text(encoding='utf-8')
        self.assertIn(role_prompt, client.requests[0][0]['content'])
        self.assertIn(NPC_ROLES_PATH.read_text(encoding='utf-8-sig').strip(), client.requests[0][0]['content'])

    def test_evaluation_and_recipient_generation_both_get_common_rules(self):
        context = json.loads((Path(__file__).parent / 'examples/recipient_feedback.json').read_text(encoding='utf-8'))
        checks = [{'requirement_id': r['id'], 'requirement_quote': r['description'], 'status': 'met',
                   'evidence': context['submission']['artifact_text'], 'reason': '제공된 실제 내용 확인'}
                  for r in context['requirements']]
        checks[0].update(status='missing', evidence='', reason='필수 내용 누락')
        client = FakeClient([output('evaluate_submission', {'checks': checks}), compose('revision_required')])
        RecipientFeedbackAgent(client).reply(context)
        self.assertEqual(len(client.requests), 2)
        self.assert_policy(client.requests)

    def test_repair_request_keeps_common_rules_without_duplication(self):
        client = FakeClient([reply('coworker'), reply('manager')])
        result = OfficeAgent(client).respond('안녕하세요', npc='manager')
        self.assertEqual(result['messages'][0]['npc'], 'manager')
        self.assertEqual(len(client.requests), 2)
        self.assert_policy(client.requests)

    def test_quoted_harassment_report_is_not_blocked_by_input_keyword(self):
        question = '상사가 저에게 멍청하다고 했는데 원래 회사에서는 이런 말을 하나요?'
        client = FakeClient([reply(message='그런 모욕을 당연하게 받아들일 필요는 없습니다.')])
        session = SimulationSession(client)
        result = session.respond(question)
        self.assertEqual(client.requests[0][-1]['content'], question)
        self.assertEqual(result['simulated_events'], [])
        self.assert_policy(client.requests)


if __name__ == '__main__':
    unittest.main()
