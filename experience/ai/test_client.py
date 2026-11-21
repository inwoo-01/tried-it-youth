import io
import json
import unittest
from unittest.mock import patch

from .client import ANTHROPIC_BASE, ModelClient


class ClaudeClientTest(unittest.TestCase):
    @patch('urllib.request.build_opener')
    def test_normal_conversation_can_reply_without_forced_lookup(self, build_opener):
        body = {'choices': [{'finish_reason': 'stop', 'message': {'role': 'assistant', 'content': '{}'}}]}
        build_opener.return_value.open.return_value = io.BytesIO(json.dumps(body).encode())
        client = ModelClient('test-key', 'https://gms.ssafy.io/gmsapi/api.openai.com/v1', 'gpt-4.1-mini')
        tools = [{'type': 'function', 'function': {'name': 'lookup', 'description': 'Look up context.',
                                                 'parameters': {'type': 'object', 'properties': {}}}}]
        result = client.complete([{'role': 'system', 'content': 'Return JSON.'},
                                  {'role': 'user', 'content': 'OK, understood.'}], tools)
        self.assertEqual(result['content'], '{}')
        request = build_opener.return_value.open.call_args.args[0]
        self.assertEqual(json.loads(request.data)['tool_choice'], 'auto')

    @patch('urllib.request.build_opener')
    def test_tool_round_trip(self, build_opener):
        opener = build_opener.return_value
        tool_use = {'type': 'tool_use', 'id': 'lookup1', 'name': 'lookup', 'input': {}}
        replies = [
            {'stop_reason': 'tool_use', 'content': [tool_use]},
            {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': '{}'}]},
        ]
        opener.open.side_effect = [io.BytesIO(json.dumps(reply).encode()) for reply in replies]
        client = ModelClient('test-key', ANTHROPIC_BASE, 'claude-haiku-5-5')
        messages = [{'role': 'system', 'content': 'Return JSON.'}, {'role': 'user', 'content': 'Hello'}]
        tools = [{'type': 'function', 'function': {'name': 'lookup', 'description': 'Look up context.',
                                                    'parameters': {'type': 'object', 'properties': {}}}}]
        messages.append(client.complete(messages, tools, tool_choice='required'))
        messages.append({'role': 'tool', 'tool_call_id': 'lookup1', 'content': '{}'})
        self.assertEqual(client.complete(messages, tools)['content'], '{}')
        first, second = [call.args[0] for call in opener.open.call_args_list]
        self.assertEqual(first.full_url, ANTHROPIC_BASE + '/messages')
        headers = {name.lower(): value for name, value in first.header_items()}
        self.assertEqual(headers['x-api-key'], 'test-key')
        self.assertEqual(headers['anthropic-version'], '2023-06-01')
        self.assertNotIn('authorization', headers)
        self.assertEqual(json.loads(first.data)['tool_choice'], {'type': 'any'})
        payload = json.loads(second.data)
        self.assertEqual(payload['tool_choice'], {'type': 'auto'})
        self.assertEqual(payload['messages'][-2]['content'], [tool_use])
        self.assertEqual(payload['messages'][-1]['content'][0]['tool_use_id'], 'lookup1')
