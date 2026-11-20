"""GMS / OpenAI Chat Completions client. No Django dependency."""

import json
import os
import urllib.error
import urllib.request
from dataclasses import dataclass


class AgentError(Exception):
    """Safe error text suitable for a CLI or future API caller."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


ANTHROPIC_BASE = 'https://gms.ssafy.io/gmsapi/api.anthropic.com/v1'


def claude_payload(model, messages, tools, choice):
    history = []
    system = []
    for message in messages:
        role = message['role']
        if role == 'system':
            system.append(message['content'])
            continue
        if role == 'tool':
            block = {'type': 'tool_result', 'tool_use_id': message['tool_call_id'],
                     'content': message['content']}
            if history and history[-1]['role'] == 'user':
                history[-1]['content'].append(block)
            else:
                history.append({'role': 'user', 'content': [block]})
            continue
        blocks = []
        if message.get('content'):
            blocks.append({'type': 'text', 'text': message['content']})
        for call in message.get('tool_calls', []):
            function = call['function']
            blocks.append({'type': 'tool_use', 'id': call['id'], 'name': function['name'],
                           'input': json.loads(function['arguments'])})
        history.append({'role': role, 'content': blocks})
    definitions = [tool['function'] for tool in tools]
    return {
        'model': model, 'system': '\n'.join(system), 'messages': history, 'max_tokens': 1200,
        'tools': [{'name': f['name'], 'description': f['description'],
                   'input_schema': f['parameters']} for f in definitions],
        'tool_choice': {'type': 'any' if choice == 'required' else choice},
    }


def claude_reply(body):
    if body['stop_reason'] not in ('end_turn', 'tool_use', 'stop_sequence'):
        raise AgentError('모델 응답이 완료되지 않았어요. 다시 시도하세요.')
    blocks = body['content']
    answer = {'role': 'assistant', 'content': ''.join(b['text'] for b in blocks if b['type'] == 'text')}
    calls = [{'id': b['id'], 'type': 'function',
              'function': {'name': b['name'], 'arguments': json.dumps(b['input'], ensure_ascii=False)}}
             for b in blocks if b['type'] == 'tool_use']
    if calls:
        answer['tool_calls'] = calls
    return answer


@dataclass(frozen=True)
class ModelClient:
    api_key: str
    base_url: str
    model: str

    @classmethod
    def from_env(cls):
        # Generic settings take priority. Otherwise retain existing GMS settings.
        generic_key = os.getenv('AI_API_KEY')
        if generic_key:
            key = generic_key
            base = os.getenv('AI_BASE_URL', '')
            model = os.getenv('AI_MODEL', 'gpt-4.1-mini')
        elif os.getenv('GMS_KEY'):
            key = os.environ['GMS_KEY']
            base = os.getenv('GMS_BASE_URL', 'https://gms.ssafy.io/gmsapi/api.openai.com/v1')
            default_model = 'claude-haiku-5-5' if base.rstrip('/') == ANTHROPIC_BASE else 'gpt-4.1-mini'
            model = os.getenv('GMS_MODEL', default_model)
        else:
            key = os.getenv('OPENAI_API_KEY', '')
            base = 'https://api.openai.com/v1'
            model = os.getenv('OPENAI_MODEL', 'gpt-4.1-mini')
        base = base.rstrip('/')
        if not key or base not in {
            'https://api.openai.com/v1',
            'https://gms.ssafy.io/gmsapi/api.openai.com/v1',
            ANTHROPIC_BASE,
        }:
            raise AgentError('API 키와 GMS/OpenAI 요청 주소 설정을 확인하세요.')
        return cls(key, base, model)

    def complete(self, messages, tools, tool_choice=None):
        payload = {
            'model': self.model,
            'messages': messages,
            'tools': tools,
            'tool_choice': tool_choice or ('required' if messages[-1]['role'] == 'user' else 'auto'),
            'response_format': {'type': 'json_object'},
            'temperature': 0.2,
            'max_tokens': 1200,
        }
        if self.base_url == ANTHROPIC_BASE:
            path = '/messages'
            headers = {'x-api-key': self.api_key, 'anthropic-version': '2023-06-01'}
            payload = claude_payload(self.model, messages, tools, payload['tool_choice'])
        else:
            path = '/chat/completions'
            headers = {'Authorization': 'Bearer ' + self.api_key}
        request = urllib.request.Request(
            self.base_url + path,
            data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
            headers={**headers, 'Content-Type': 'application/json'},
        )
        try:
            with urllib.request.build_opener(NoRedirect()).open(request, timeout=30) as response:
                body = json.load(response)
            if self.base_url == ANTHROPIC_BASE:
                return claude_reply(body)
            choice = body['choices'][0]
            if choice.get('finish_reason') not in ('stop', 'tool_calls'):
                raise AgentError('모델 응답이 완료되지 않았어요. 다시 시도하세요.')
            message = choice['message']
            return {k: message[k] for k in ('role', 'content', 'tool_calls') if k in message}
        except urllib.error.HTTPError as exc:
            if exc.code >= 500:
                raise AgentError(f'AI 제공 서버가 일시적으로 응답하지 못했어요 (HTTP {exc.code}). 잠시 후 다시 시도하세요.') from None
            raise AgentError(f'AI 요청 실패 (HTTP {exc.code}). 인증·잔액·모델 설정을 확인하세요.') from None
        except (urllib.error.URLError, TimeoutError, OSError):
            raise AgentError('AI 서버에 연결하지 못했어요. 잠시 후 다시 시도하세요.') from None
        except (ValueError, KeyError, IndexError, TypeError):
            raise AgentError('AI 응답 형식을 읽을 수 없어요. 다시 시도하세요.') from None
