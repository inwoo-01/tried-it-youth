"""선배 상담에 통합된 게임 마감 정보가 전달되는지 검증."""
import json
from unittest.mock import Mock

from experience.services.mail_ai import ModelMailAI


def test_coach_receives_trusted_deadline_without_private_answer(monkeypatch):
    client = Mock()
    client.complete.return_value = {"tool_calls": [{"function": {
        "name": "coach_reply", "arguments": json.dumps({"reply": "17시까지 검토 요청해 주세요.", "learned_terms": []})
    }}]}
    monkeypatch.setattr("experience.services.mail_ai.ModelClient.from_env", lambda: client)
    context = {"mission": {"id": "task-1", "prompt": "EOD까지 확인해 주세요.",
                          "deadline": {"time": "17:00", "milestone": "request_review"},
                          "model": "비공개 예시 답안"},
               "recipient": {"name": "마케팅팀"}, "questions": [], "terms": {},
               "question": "EOD가 뭐예요?"}
    ModelMailAI().coach(context)
    messages = client.complete.call_args.args[0]
    payload = json.loads(messages[1]["content"])
    assert payload["deadline"] == context["mission"]["deadline"]
    assert "비공개 예시 답안" not in messages[1]["content"]

def test_exact_deadline_question_uses_server_milestone_without_model():
    context = {"mission": {"deadline": {"time": "17:00", "milestone": "request_review"}},
               "question": "그럼 정확히 몇 시까지예요?"}
    result = ModelMailAI().coach(context)
    assert "17:00" in result["reply"]
    assert "검토를 요청" in result["reply"]
