"""pytest 공통 설정. pytest를 실행할 때만 적용되며 배포 서버와 runserver에는 쓰이지 않습니다.

- 테스트는 게임을 처음부터 끝까지 자동으로 진행하며 메일·상담을 여러 번 보냅니다.
  외부 AI를 부르지 않도록 기존 Demo 클래스를 가짜 AI로 씁니다(키 없이 실행, 비용 없음).
- 같은 이유로 AI 사용량 제한을 끕니다. 제한 자체는 test_ai_limit.py에서 따로 검증합니다.
- 각 테스트는 필요하면 settings 픽스처로 위 값을 다시 바꿀 수 있습니다.
"""

import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def test_ai_settings(settings):
    settings.OFFICE_MAIL_AI_BACKEND = "experience.services.mail_ai.DemoMailAI"
    settings.OFFICE_WORKFLOW_AI_BACKEND = "experience.services.workflow_ai.DemoWorkflowAI"
    settings.AI_LIMIT_PER_SESSION_HOUR = 0
    settings.AI_LIMIT_GLOBAL_HOUR = 0
    settings.AI_LIMIT_GLOBAL_DAY = 0
    cache.clear()
    yield
    cache.clear()
