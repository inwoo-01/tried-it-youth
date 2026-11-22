"""AI 사용량 제한: AI를 부르는 행동만 세고, 한도를 넘으면 AI를 부르지 않고 429로 막는지 검증합니다."""

import json

import pytest
from django.test import Client
from django.urls import reverse

pytestmark = pytest.mark.django_db


def new_client():
    client = Client()
    assert client.get(reverse("experience:mail_state")).status_code == 200  # 세션 생성
    return client


def post(client, action, **payload):
    return client.post(reverse("experience:mail_action"), json.dumps({"action": action, "revision": -1, **payload}),
                       content_type="application/json")


def test_session_hourly_limit_blocks_ai_actions(settings):
    settings.AI_LIMIT_PER_SESSION_HOUR = 2
    client = new_client()
    # 한도 안의 요청은 게임 규칙으로 넘어갑니다(여기서는 revision이 맞지 않아 409).
    assert post(client, "ask", question="EOD가 뭐예요?").status_code == 409
    assert post(client, "chat", peer="manager", text="안녕하세요").status_code == 409
    blocked = post(client, "send_mail", recipient="manager")
    assert blocked.status_code == 429
    assert "잠시 후 다시 시도" in blocked.json()["error"]


def test_non_ai_actions_are_not_counted(settings):
    settings.AI_LIMIT_PER_SESSION_HOUR = 1
    client = new_client()
    for _ in range(3):
        assert post(client, "move", path=[]).status_code != 429
        assert post(client, "read", mail_id="none").status_code != 429
    assert post(client, "ask", question="EOD가 뭐예요?").status_code != 429
    assert post(client, "ask", question="EOD가 뭐예요?").status_code == 429


def test_each_browser_has_its_own_hourly_limit(settings):
    settings.AI_LIMIT_PER_SESSION_HOUR = 1
    first, second = new_client(), new_client()
    assert post(first, "ask", question="질문").status_code != 429
    assert post(first, "ask", question="질문").status_code == 429
    assert post(second, "ask", question="질문").status_code != 429


def test_global_daily_limit_applies_across_browsers(settings):
    settings.AI_LIMIT_GLOBAL_DAY = 2
    first, second = new_client(), new_client()
    assert post(first, "ask", question="질문").status_code != 429
    assert post(second, "ask", question="질문").status_code != 429
    assert post(second, "ask", question="질문").status_code == 429
    assert post(first, "ask", question="질문").status_code == 429


def test_global_hourly_limit_applies_across_browsers(settings):
    settings.AI_LIMIT_GLOBAL_HOUR = 1
    first, second = new_client(), new_client()
    assert post(first, "ask", question="질문").status_code != 429
    assert post(second, "ask", question="질문").status_code == 429
