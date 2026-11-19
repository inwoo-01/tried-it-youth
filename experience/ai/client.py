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
            model = os.getenv('GMS_MODEL', 'gpt-4.1-mini')
        else:
            key = os.getenv('OPENAI_API_KEY', '')
            base = 'https://api.openai.com/v1'
            model = os.getenv('OPENAI_MODEL', 'gpt-4.1-mini')
        base = base.rstrip('/')
        if not key or base not in {
            'https://api.openai.com/v1',
            'https://gms.ssafy.io/gmsapi/api.openai.com/v1',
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
        request = urllib.request.Request(
            self.base_url + '/chat/completions',
            data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
            headers={'Authorization': 'Bearer ' + self.api_key, 'Content-Type': 'application/json'},
        )
        try:
            with urllib.request.build_opener(NoRedirect()).open(request, timeout=30) as response:
                body = json.load(response)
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
