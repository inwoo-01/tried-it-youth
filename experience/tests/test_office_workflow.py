"""업무 상태 전이와 위조·중복·오래된 응답 방지의 통합 검증."""

import copy
from uuid import uuid4

import pytest

from experience.services import office_mail, office_workflow
from experience.services.workflow_ai import DemoWorkflowAI
from experience.tests.test_office_mail import approval_mission, post, review_exercise, start, state, success_mail

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def demo(settings, approval_mission):
    settings.OFFICE_WORKFLOW_AI_BACKEND = "experience.services.workflow_ai.DemoWorkflowAI"


def save(client, body=None):
    current = state(client)
    task = office_mail.current_mission(client.session[office_mail.SESSION_KEY])
    body = body or "안녕하세요. " + " / ".join(g.split("|")[0] for g in task["must"])
    return post(client, "save_work", work_version=(current["workflow"]["current"] or {}).get("version", 0),
                subject="업무 결과물", body=body, attachment_id=task["workflow"].get("required_attachment"))


def submit(client, recipient=None, **extra):
    current = state(client)
    recipient = recipient or current["mission"]["to"]
    task = office_mail.current_mission(client.session[office_mail.SESSION_KEY])
    extra.setdefault("cc", [peer for peer in task["workflow"]["required_cc"] if peer != recipient])
    return post(client, "send", work_version=current["workflow"]["current"]["version"],
                recipient=recipient, request_id=uuid4().hex, **extra)


def test_complete_requires_approval_receipt_and_report_for_current_version(client):
    start(client)
    save(client)
    early = submit(client, approved=True, approval={"status": "approved"}, expected_recipients=["marketing"])
    assert early["workflow"]["delivery"]["status"] == "approval_required"
    post(client, "report_sent", status=409)
    post(client, "next", status=409)
    post(client, "request_review", work_version=1)
    assert state(client)["workflow"]["approved_version"] == 1
    assert submit(client)["workflow"]["delivery"]["status"] == "accepted"
    post(client, "next", status=409)
    done = post(client, "report_sent")
    assert done["workflow"]["phase"] == "completed"
    assert done["state"]["day_progress"][0] == 1
    post(client, "next")
    assert state(client)["state"]["mission_index"] == 1


def test_edit_invalidates_approval_and_old_receipt_but_keeps_history(client):
    start(client)
    first = success_mail(client)
    old = copy.deepcopy(first["workflow"])
    changed = save(client, old["current"]["body"] + " 보완 사항을 추가했습니다.")
    assert changed["workflow"]["current"]["version"] == 2
    assert changed["workflow"]["approved_version"] is None
    assert changed["workflow"]["delivery"] is None
    assert changed["workflow"]["reviews"] == old["reviews"]
    assert changed["workflow"]["deliveries"] == old["deliveries"]
    post(client, "report_sent", status=409)
    assert submit(client)["workflow"]["delivery"]["status"] == "approval_required"
    post(client, "request_review", work_version=2)
    submit(client)
    assert post(client, "report_sent")["workflow"]["phase"] == "completed"


def test_identical_save_does_not_invalidate_approval(client):
    start(client)
    saved = save(client)
    post(client, "request_review", work_version=1)
    again = save(client, saved["workflow"]["current"]["body"])
    assert again["workflow"]["current"]["version"] == 1
    assert again["workflow"]["approved_version"] == 1


def test_wrong_recipient_is_recorded_not_silently_corrected(client):
    start(client)
    success_mail(client)
    result = submit(client, "hr")
    feedback = result["messenger"][-1]
    assert feedback["sender"]["id"] == "hr"
    assert feedback["status"] == "wrong_recipient"
    assert feedback["next_action"] == "confirm_recipient"
    assert result["mail"][-1]["to"] == "hr"
    assert "report_sent" not in result["workflow"]["allowed_actions"]
    post(client, "report_sent", status=409)
    assert submit(client, "marketing")["workflow"]["delivery"]["status"] == "accepted"


def test_review_requests_do_not_apply_final_delivery_approval_gate(client):
    start(client)
    save(client, "내용을 이해하지 못하고 임의로 작성했습니다.")
    failed = post(client, "request_review", work_version=1)
    assert failed["workflow"]["review"]["status"] == "needs_revision"
    assert not failed["workflow"]["deliveries"]
    assert all(item["folder"] == "messenger" for item in failed["mail"])
    duplicate = post(client, "request_review", work_version=1)
    assert duplicate["workflow"]["reviews"] == failed["workflow"]["reviews"]
    save(client)
    assert post(client, "request_review", work_version=2)["workflow"]["approved_version"] == 2


@pytest.mark.parametrize("status,next_action", [("revision_required", "revise_and_resubmit"),
                         ("needs_information", "provide_missing_information")])
def test_recipient_feedback_branches_do_not_complete(client, monkeypatch, status, next_action):
    start(client)
    success_mail(client)
    monkeypatch.setattr(DemoWorkflowAI, "recipient", lambda *args: {"status": status, "reply": "추가 자료가 필요해요."})
    result = submit(client)
    assert result["workflow"]["delivery"]["status"] == status
    assert result["messenger"][-1]["next_action"] == next_action
    post(client, "report_sent", status=409)
    post(client, "next", status=409)


def test_failed_delivery_retries_same_id_and_deduplicates_feedback(client, monkeypatch):
    start(client)
    first = success_mail(client)
    original = DemoWorkflowAI.recipient

    def broken(self, context):
        raise RuntimeError("provider failure")

    monkeypatch.setattr(DemoWorkflowAI, "recipient", broken)
    failed = submit(client)
    d = failed["workflow"]["delivery"]
    assert d["status"] == "error" and failed["operation_error"]
    assert len(failed["mail"]) == len(first["mail"]) + 1
    assert len(failed["messenger"]) == len(first["messenger"])
    post(client, "report_sent", status=409)
    monkeypatch.setattr(DemoWorkflowAI, "recipient", original)
    retried = post(client, "retry_delivery", work_version=1, delivery_id=d["id"])
    assert retried["workflow"]["delivery"]["id"] == d["id"]
    assert retried["workflow"]["delivery"]["status"] == "accepted"
    assert len(retried["mail"]) == len(failed["mail"])
    duplicate = post(client, "retry_delivery", work_version=1, delivery_id=d["id"])
    assert duplicate["messenger"] == retried["messenger"]


def test_duplicate_send_request_does_not_send_twice(client):
    start(client)
    success_mail(client)
    token = uuid4().hex
    one = post(client, "send", work_version=1, recipient="marketing", request_id=token)
    two = post(client, "send", work_version=1, recipient="marketing", request_id=token)
    assert two["mail"] == one["mail"] and two["messenger"] == one["messenger"]
    post(client, "send", status=409, work_version=1, recipient="hr", request_id=token)


def test_stale_mission_version_and_retry_are_rejected(client):
    start(client)
    first = success_mail(client)
    old_id = first["workflow"]["delivery"]["id"]
    save(client)
    post(client, "request_review", status=409, work_version=1)
    post(client, "send", status=409, work_version=1, recipient="marketing", request_id=uuid4().hex)
    post(client, "retry_delivery", status=409, work_version=2, delivery_id=old_id)
    post(client, "request_review", status=409, work_version=2, mission_id="d7-m3")
    post(client, "save_work", status=409, work_version=True, subject="test", body="cannot overwrite")


def test_late_ai_response_cannot_overwrite_newer_session(client, monkeypatch):
    start(client)
    save(client)

    def delayed(self, context):
        session = client.session
        newer = copy.deepcopy(session[office_mail.SESSION_KEY])
        newer["revision"] += 1
        newer["workflows"]["d1-m1"]["versions"].append({
            "version": 2, "subject": "새 버전", "body": "다른 탭에서 저장한 최신 결과물입니다.", "at": "now"})
        session[office_mail.SESSION_KEY] = newer
        session.save()
        return {"status": "approved", "reply": "늦게 도착한 승인"}

    monkeypatch.setattr(DemoWorkflowAI, "review", delayed)
    post(client, "request_review", status=409, work_version=1)
    latest = state(client)["workflow"]
    assert latest["current"]["version"] == 2
    assert latest["reviews"] == [] and latest["approved_version"] is None


def test_model_adapter_receives_server_owned_context(client, monkeypatch, settings):
    from experience.ai.recipient_feedback import RecipientFeedbackAgent
    captured = []

    def reply(self, context):
        captured.append(copy.deepcopy(context))
        return {"status": "accepted", "reply": "확인했습니다."}

    settings.OFFICE_WORKFLOW_AI_BACKEND = "experience.services.workflow_ai.ModelWorkflowAI"
    monkeypatch.setattr(RecipientFeedbackAgent, "reply", reply)
    start(client)
    save(client)
    post(client, "request_review", work_version=1, approval={"required": True}, recipient="hr")
    assert captured[-1]["recipient"]["id"] == "manager"
    assert captured[-1]["approval"]["required"] is False
    submit(client, approval={"status": "rejected"}, expected_recipients=["hr"], body="forged body")
    c = captured[-1]
    assert c["approval"] == {"required": True, "status": "approved", "approved_version": "1"}
    assert c["expected_recipients"][0]["id"] == "marketing"
    assert c["recipient"]["id"] == "marketing" and c["submission"]["id"].startswith("delivery-")
    assert c["submission"]["body"] != "forged body"
    assert c["requirements"] and c["instruction"]


def test_reload_restores_workflow_and_legacy_history_does_not_approve_current_version(client):
    start(client)
    current = success_mail(client)
    assert state(client)["workflow"] == current["workflow"]
    session = client.session
    saved = session[office_mail.SESSION_KEY]
    saved.pop("workflows")
    session[office_mail.SESSION_KEY] = saved
    session.save()
    loaded = state(client)
    assert loaded["mail"] == current["mail"]
    assert loaded["workflow"]["approved_version"] is None
    post(client, "next", status=409)


def test_each_mission_defines_server_owned_workflow_rules():
    missions = [m for day in office_mail.scenario()["days"] for m in day["missions"]]
    assert len(missions) == 21
    assert len({m["workflow"]["recipients"][0] for m in missions}) > 1
    for m in missions:
        rules = m["workflow"]
        assert rules["reviewer"] in office_mail.PEOPLE
        assert type(rules["approval_required"]) is bool
        assert rules["requirements"]
        assert all(p in office_mail.PEOPLE for p in rules["recipients"])


def test_review_error_can_retry_without_creating_false_approval(client, monkeypatch):
    start(client)
    save(client)
    original = DemoWorkflowAI.review
    monkeypatch.setattr(DemoWorkflowAI, "review", lambda *args: {"status": "invalid", "reply": "실패"})
    failed = post(client, "request_review", work_version=1)
    assert failed["workflow"]["review"]["status"] == "error"
    assert failed["operation_error"] and failed["workflow"]["approved_version"] is None
    assert failed["workflow"]["current"]["body"]
    monkeypatch.setattr(DemoWorkflowAI, "review", original)
    retried = post(client, "request_review", work_version=1)
    assert retried["workflow"]["approved_version"] == 1
    assert len(retried["workflow"]["reviews"]) == 2


def test_mission_without_required_approval_uses_server_rule(client, monkeypatch):
    start(client)
    task = office_mail.current_mission(client.session[office_mail.SESSION_KEY])
    monkeypatch.setitem(task["workflow"], "approval_required", False)
    save(client)
    result = submit(client)
    assert result["workflow"]["delivery"]["status"] == "accepted"
    assert result["workflow"]["review"] is None
    assert post(client, "report_sent")["workflow"]["phase"] == "completed"


def test_workflow_history_survives_next_mission_and_reload(client):
    start(client)
    success_mail(client)
    reported = post(client, "report_sent")
    old_history = reported["workflow_history"]
    post(client, "next")
    restored = state(client)
    assert restored["workflow_history"] == old_history
    assert old_history[0]["reviews"][0]["status"] == "approved"
    assert old_history[0]["deliveries"][0]["status"] == "accepted"
    assert old_history[0]["report"]["version"] == 1

def test_manager_progress_uses_current_receipt_and_report(client):
    start(client)
    success_mail(client)
    def ask(question):
        return office_mail.manager_reply(client.session[office_mail.SESSION_KEY], question)

    assert "완료 보고해 주세요" in ask("팀장님, 다 된 건가요?")
    save(client, "현재 결과물을 수정하여 새 버전을 저장합니다.")
    assert "검토를 요청" in ask("다음 단계는요?")
    success_mail(client)
    post(client, "report_sent")
    assert "다음 업무" in ask("완료됐나요?")
