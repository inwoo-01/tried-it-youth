import copy
import json
import unittest

from .agent import ROOT, load_mission
from .client import AgentError
from .simulation import SimulationExecutor, SimulationSession
from .test_agent import FakeClient, reply


def record(kind, content, target_npc='none', target_name=''):
    return {'kind': kind, 'target_npc': target_npc}


def call(name, args):
    return {'role': 'assistant', 'content': None, 'tool_calls': [{
        'id': 'call1', 'type': 'function',
        'function': {'name': name, 'arguments': json.dumps(args, ensure_ascii=False)}}]}


class SituationTests(unittest.TestCase):
    def setUp(self):
        self.session = SimulationSession(FakeClient([]))

    def executor(self, text, mission=None):
        return SimulationExecutor(mission or self.session.mission, self.session.state, text)

    def test_all_scenarios_load_without_mission_specific_policy(self):
        data = json.loads((ROOT / 'scenarios/office_language_v1.json').read_text(encoding='utf-8-sig'))
        for day in data['days']:
            for m in day['missions']:
                s = SimulationSession(FakeClient([]), mission_id=m['id'])
                self.assertEqual(s.mission['message'], m['message'])
                self.assertNotIn('choices', s.mission)

    def test_communication_without_document_is_recorded_without_inventing_approval(self):
        ex = self.executor('개발팀에 알리고 왔습니다')
        result = ex.execute('record_user_action', record('communicate', ex.user_text, 'department', '개발팀'))
        self.assertEqual(result['code'], 'user_communicate')
        self.assertEqual(ex.state['work']['version'], 0)
        self.assertIsNone(result['detail']['review'])
        self.assertNotIn('wrong_recipient', str(result))  # Interpretation belongs to the model, not a fixed branch.

    def test_npc_information_is_retrieved_through_consultation(self):
        ex = self.executor('고객사에 안내했어요')
        ex.execute('record_user_action', record('communicate', ex.user_text, 'department', '고객사'))
        recipient = ex.mission['id'] + ':condition:recipient'
        receiver = ex.execute('observe_context', {'npc': 'department'})
        self.assertNotIn(recipient, [i['evidence_id'] for i in receiver['items']])
        result = ex.execute('consult_npc', {'from_npc': 'department', 'to_npc': 'manager', 'question': '이번 안내 수신 대상이 맞나요?'})
        self.assertIn(recipient, [i['evidence_id'] for i in result['items']])
        self.assertEqual(result['code'], 'npc_consulted')

    def test_assessment_needs_real_observation_and_source(self):
        ex = self.executor('다음 주에 처리하겠습니다')
        args = {'topic': '일정', 'finding': '마감과 비교 필요', 'status': 'uncertain',
                'source_ids': ['invented'], 'event_ids': ['invented']}
        self.assertIn('error', ex.execute('assess_situation', args))
        action = ex.execute('record_user_action', record('plan', ex.user_text))
        sources = ex.execute('observe_context', {'npc': 'manager'})
        args['source_ids'] = [i['evidence_id'] for i in sources['items'] if i['evidence_id'].endswith(':deadline')]
        args['event_ids'] = [action['evidence_id']]
        result = ex.execute('assess_situation', args)
        self.assertEqual(result['detail']['provenance'], 'model_interpretation')

    def test_model_cannot_fabricate_content_target_or_repeat_action(self):
        ex = self.executor('운영팀에 알렸어요')
        self.assertIn('error', ex.execute('record_user_action', {**record('communicate', '', 'department'), 'content': '완성된 기획안 전달'}))
        self.assertIn('error', ex.execute('record_user_action', {**record('communicate', '', 'department'), 'target_name': '인사팀'}))
        ex.execute('record_user_action', record('communicate', ex.user_text, 'department', '운영팀'))
        self.assertIn('error', ex.execute('record_user_action', record('communicate', ex.user_text, 'department', '운영팀')))
        self.assertEqual(len(ex.state['events']), 1)

    def test_review_without_work_cannot_be_approved(self):
        ex = self.executor('검토 부탁드립니다')
        ex.execute('record_user_action', record('request_review', ex.user_text, 'manager'))
        result = ex.execute('review_work', {'decision': 'approved', 'reason': '문제없음', 'source_ids': []})
        self.assertIn('error', result)
        self.assertIsNone(ex.state['work']['review'])

    def test_review_uses_scenario_scope_and_edit_invalidates_version(self):
        ex = self.executor('회의 안건: 일정 결정, 예산 승인')
        ex.execute('record_user_action', record('update_work', ex.user_text))
        ex2 = SimulationExecutor(ex.mission, ex.state, '검토해주세요')
        ex2.execute('record_user_action', record('request_review', ex2.user_text, 'manager'))
        ex2.execute('observe_context', {'npc': 'manager'})
        result = ex2.execute('review_work', {'decision': 'needs_revision', 'reason': '일정의 구체성이 부족함',
                                           'source_ids': [ex.mission['id'] + ':condition:scope']})
        self.assertEqual(result['code'], 'work_reviewed')
        ex3 = SimulationExecutor(ex.mission, ex2.state, '일정은 목요일 3시로 수정')
        ex3.execute('record_user_action', record('update_work', ex3.user_text))
        self.assertEqual(ex3.state['work']['version'], 2)
        self.assertIsNone(ex3.state['work']['review'])

    def test_changed_or_missing_recipient_is_source_data_not_a_fixed_team(self):
        mission = copy.deepcopy(self.session.mission)
        mission['clarifications']['recipient'] = '이번 담당자는 QA 담당자입니다.'
        ex = self.executor('QA 담당자에게 알렸어요', mission)
        result = ex.execute('observe_context', {'npc': 'manager'})
        self.assertIn('QA 담당자', str(result))
        self.assertNotIn('운영팀', str(result))
        del mission['clarifications']['recipient']
        result = self.executor('누구에게 알리나요', mission).execute('observe_context', {'npc': 'manager'})
        self.assertFalse(any(i['evidence_id'].endswith(':recipient') for i in result['items']))

    def test_consultation_requires_both_npc_messages(self):
        ex = self.executor('개발팀에 알렸어요')
        action = ex.execute('record_user_action', record('communicate', ex.user_text, 'department', '개발팀'))
        ex.execute('consult_npc', {'from_npc': 'department', 'to_npc': 'manager', 'question': '누가 담당하나요?'})
        ex.execute('assess_situation', {'topic': '수신 확인', 'finding': '요청자 확인 필요', 'status': 'uncertain',
                                       'source_ids': ['mission-01:condition:recipient'],
                                       'event_ids': [action['evidence_id']]})
        value = json.loads(reply([action['evidence_id']])['content'])
        with self.assertRaises(AgentError):
            ex.validate_response(value)
        value['messages'].append({'npc': 'department', 'text': '담당 여부를 요청자에게 확인합니다.'})
        ex.validate_response(value)

    def test_failed_final_response_rolls_back_entire_turn(self):
        responses = [call('record_user_action', record('communicate', '개발팀에 알렸어요', 'department', '개발팀')),
                     reply(['fake']), reply(['fake'])]
        s = SimulationSession(FakeClient(responses))
        with self.assertRaises(AgentError):
            s.respond('개발팀에 알렸어요')
        self.assertEqual(s.state['events'], [])
        self.assertEqual(s.agent.turns, [])
        self.assertIsNone(s.agent.action_executor)

    def test_tool_result_returns_to_model_before_response_and_persists(self):
        responses = [call('record_user_action', record('defer', '다음에 알려드리겠습니다')),
                     reply(['mission-01:event:1'])]
        s = SimulationSession(FakeClient(responses))
        result = s.respond('다음에 알려드리겠습니다')
        self.assertEqual(result['simulated_events'][0]['code'], 'user_defer')
        self.assertIn('user_defer', s.agent.client.requests[-1][-1]['content'])
        self.assertEqual(len(s.state['events']), 1)

    def test_action_cycle_requires_observation_assessment_then_consultation(self):
        ex = self.executor('고객사에 확정 안내했어요')
        action = ex.execute('record_user_action', record('communicate', ex.user_text, 'department'))
        tools, choice = ex.next_tools()
        self.assertEqual(choice, 'required')
        self.assertEqual([t['function']['name'] for t in tools], ['observe_context'])
        ex.execute('observe_context', {'npc': 'manager'})
        tools, choice = ex.next_tools()
        self.assertEqual([t['function']['name'] for t in tools], ['assess_situation'])
        ex.execute('assess_situation', {'topic': '조건', 'finding': '확정 여부와 상충', 'status': 'conflict',
                                       'source_ids': ['mission-01:message'], 'event_ids': [action['evidence_id']]})
        tools, choice = ex.next_tools()
        self.assertEqual(choice, 'required')
        self.assertEqual(tools[0]['function']['parameters']['properties']['from_npc']['enum'], ['department'])
        self.assertEqual(tools[0]['function']['parameters']['properties']['to_npc']['enum'], ['manager'])

    def test_raw_user_text_is_attached_by_executor_not_rewritten_by_model(self):
        ex = self.executor('참석자들 주소를 모두 CC에 넣어 안내 메일 보냈어요')
        event = ex.execute('record_user_action', {'kind': 'communicate', 'target_npc': 'department'})
        self.assertEqual(event['detail']['content'], ex.user_text)
        self.assertNotIn('target_name', event['detail'])

    def test_term_reply_from_wrong_npc_is_repaired_with_explicit_expected_role(self):
        for question, query, term in [('CC가 뭔가요?', 'CC', 'CC'), ('cc??', 'cc', 'CC'),
                                      ('펜딩이 뭐야?', '펜딩', '펜딩')]:
            with self.subTest(question=question):
                evidence_id = 'mission-02:term:' + term
                value = {'messages': [{'npc': 'coworker', 'text': '조회한 용어를 설명합니다.'}],
                         'focus': 'meaning', 'evidence_ids': [evidence_id], 'proposed_actions': []}
                wrong = {'role': 'assistant', 'content': json.dumps(value, ensure_ascii=False)}
                value['messages'][0]['npc'] = 'manager'
                fixed = {'role': 'assistant', 'content': json.dumps(value, ensure_ascii=False)}
                client = FakeClient([call('lookup_term', {'query': query}), wrong, fixed])
                session = SimulationSession(client, mission_id='mission-02')
                result = session.respond(question, npc='manager')
                self.assertEqual(result['messages'][0]['npc'], 'manager')
                self.assertEqual(result['tool_trace'][0]['result']['items'][0]['term'], term)
                repair = client.requests[-1][-1]['content']
                self.assertIn('첫 메시지의 npc는 반드시 manager', repair)
                self.assertIn('현재 값은 coworker', repair)
                self.assertEqual(session.state['events'], [])

    def test_turn_context_remains_bounded_after_long_session(self):
        state = copy.deepcopy(self.session.state)
        for i in range(120):
            ex = SimulationExecutor(self.session.mission, state, '알림 ' + str(i))
            ex.execute('record_user_action', record('communicate', ex.user_text, 'department'))
            state = ex.state
        self.assertEqual(len(state['events']), 100)
        self.assertLess(len(json.dumps(ex.context(), ensure_ascii=False)), 8000)

    def test_long_reasoning_notes_are_summarized_without_changing_saved_records(self):
        state = copy.deepcopy(self.session.state)
        state['work']['content'] = '작' * 2000
        state['latest_plan'] = '계' * 2000
        state['assessments'] = [{'topic': '주' * 2000, 'finding': '판' * 2000}] * 2
        ex = SimulationExecutor(self.session.mission, state, '확인해주세요')
        self.assertLess(len(json.dumps(ex.context(), ensure_ascii=False)), 8000)
        self.assertEqual(len(ex.state['assessments'][0]['finding']), 2000)


if __name__ == '__main__':
    unittest.main()
