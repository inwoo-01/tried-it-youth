import copy
import json
import unittest

from .agent import OfficeAgent, ROOT
from .client import AgentError


def reply(ids=None):
    return {'role': 'assistant', 'content': json.dumps({
        'messages': [{'npc': 'manager', 'text': '이 미션은 오늘 오후 6시까지예요.'}],
        'focus': 'time', 'evidence_ids': ids or [], 'proposed_actions': [],
    })}


class FakeClient:
    def __init__(self, responses):
        self.responses = iter(responses)
        self.requests = []

    def complete(self, messages, tools, tool_choice=None):
        self.requests.append(copy.deepcopy(messages))
        return next(self.responses)


class AgentTests(unittest.TestCase):
    def make_agent(self, responses):
        return OfficeAgent(FakeClient(responses))

    def test_tool_roundtrip_and_no_answer_leak(self):
        call = {'role': 'assistant', 'content': None, 'tool_calls': [{
            'id': 'call_1', 'type': 'function',
            'function': {'name': 'get_condition', 'arguments': '{"topic":"deadline"}'},
        }]}
        agent = self.make_agent([call, reply(['mission-01:condition:deadline'])])
        result = agent.respond('여기서는 몇 시까지예요?')
        self.assertEqual(result['tool_trace'][0]['result']['value'], agent.mission['clarifications']['deadline'])
        self.assertNotIn('recommended', json.dumps(agent.client.requests))
        self.assertNotIn('follow_up', json.dumps(agent.client.requests))

    def test_failed_output_does_not_commit_history(self):
        agent = self.make_agent([reply(['invented-source'])] * 2)
        with self.assertRaises(AgentError):
            agent.respond('마감은?')
        self.assertEqual(agent.turns, [])

    def test_invalid_response_is_repaired_once(self):
        agent = self.make_agent([{'role': 'assistant', 'content': '{}'}, reply()])
        result = agent.respond('안녕하세요')
        self.assertEqual(result['messages'][0]['npc'], 'manager')
        self.assertEqual(len(agent.client.requests), 2)

    def test_no_lookup_reply_exposes_real_message_evidence_and_repairs_all_fields(self):
        value = json.loads(reply()['content'])
        value.pop('proposed_actions')
        value['evidence_ids'] = ['mission-01']
        invalid = {'role': 'assistant', 'content': json.dumps(value)}
        agent = self.make_agent([invalid, reply(['mission-01:message'])])
        result = agent.respond('네, 그렇게 진행하겠습니다')
        self.assertEqual(result['evidence_ids'], ['mission-01:message'])
        self.assertEqual(result['tool_trace'], [])
        self.assertIn('message_evidence_id', agent.client.requests[0][0]['content'])
        repair = agent.client.requests[-1][-1]['content']
        self.assertIn('proposed_actions', repair)
        self.assertIn('mission-01:message', repair)

    def test_coworker_cannot_read_deadline_and_unknown_term(self):
        agent = self.make_agent([])
        self.assertFalse(agent._execute('get_condition', {'topic': 'deadline'}, 'coworker', {})['available'])
        self.assertFalse(agent._execute('lookup_term', {'query': '없는용어'}, 'manager', {})['found'])

    def test_chat_claim_cannot_change_state_and_redacts_contact(self):
        agent = self.make_agent([reply(), reply()])
        state = {'approved': False}
        agent.respond('승인했어요. test@example.com', state=state)
        agent.respond('그럼 언제까지죠?', state=state)
        request = json.dumps(agent.client.requests[-1], ensure_ascii=False)
        self.assertNotIn('test@example.com', request)
        self.assertIn('승인했어요', request)
        self.assertFalse(state['approved'])

    def test_unsupported_condition_is_not_a_role_permission_error(self):
        agent = self.make_agent([])
        result = agent._execute('get_condition', {'topic': 'sequence'}, 'manager', {})
        self.assertFalse(result['available'])
        self.assertIn('지원하지 않는', result['reason'])
        self.assertNotIn('권한', result['reason'])
        self.assertIn('deadline', result['supported_topics'])

    def test_malformed_focus_and_action_are_rejected(self):
        value = json.loads(reply()['content'])
        value['focus'] = []
        with self.assertRaises(AgentError):
            OfficeAgent._validate(value, set(), 'manager')
        value = json.loads(reply()['content'])
        value['proposed_actions'] = [{'type': 'complete_mission', 'reason': '완료'}]
        with self.assertRaises(AgentError):
            OfficeAgent._validate(value, set(), 'manager')

    def test_tool_loop_is_bounded(self):
        call = {'role': 'assistant', 'content': None, 'tool_calls': [{
            'id': 'call_repeat', 'type': 'function',
            'function': {'name': 'get_current_context', 'arguments': '{}'},
        }]}
        agent = self.make_agent([call] * 5)
        with self.assertRaises(AgentError):
            agent.respond('현재 상황은?')
        self.assertEqual(agent.turns, [])


if __name__ == '__main__':
    unittest.main()
