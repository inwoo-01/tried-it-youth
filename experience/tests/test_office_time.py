"""동시 업무·행동 시계·마감·퇴근 경계와 기록 보존 통합 테스트."""

import copy
from uuid import uuid4

import pytest

from experience.services import office_mail, office_time
from experience.services.workflow_ai import DemoWorkflowAI
from experience.tests.test_office_mail import approval_mission, post, review_exercise, start, state, success_mail
from experience.tests.test_office_workflow import save
from experience.tests.test_office_space import walk

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def demo(settings, approval_mission):
    settings.OFFICE_WORKFLOW_AI_BACKEND = "experience.services.workflow_ai.DemoWorkflowAI"


def set_clock(client, value):
    session = client.session
    saved = copy.deepcopy(session[office_mail.SESSION_KEY])
    saved["game_minutes"] = office_time.minutes(value)
    saved["revision"] += 1
    session[office_mail.SESSION_KEY] = saved
    session.save()


def test_start_at_nine_and_release_three_distinct_deadlines(client):
    chosen = post(client, "choose_character", gender="female")
    assert chosen["clock"]["now"] == "09:00"
    current = post(client, "finish_intro")
    assert len(current["daily_tasks"]) == 3
    assert len({t["deadline"]["time"] for t in current["daily_tasks"]}) == 3
    assert all(t["deadline"]["milestone"] in ("send", "request_review") for t in current["daily_tasks"])
    assert len(current["mail"]) == 3
    assert {item["at"] for item in current["mail"]} == {"09:00"}
    assert post(client, "finish_intro")["mail"] == current["mail"]
    assert current["clock"]["now"] == "09:00"


def test_task_selection_is_free_and_any_daily_task_can_be_first(client):
    start(client)
    before = state(client)
    selected = post(client, "select_task", target_mission_id="d1-m3")
    assert selected["mission"]["id"] == "d1-m3"
    assert selected["clock"]["now"] == before["clock"]["now"]
    completed = success_mail(client)
    assert completed["workflow"]["delivery"]["status"] == "accepted"
    post(client, "report_sent")
    assert state(client)["state"]["day_progress"][0] == 1
    assert not state(client)["state"]["day_finished"]
    assert post(client, "select_task", target_mission_id="d1-m1")["workflow"]["current"] is None
    post(client, "select_task", status=409, target_mission_id="d2-m1")


def test_read_save_ask_and_undo_clock_costs_and_duplicate_reads(client):
    start(client)
    assert state(client)["clock"]["now"] == "09:07"
    post(client, "read", mail_id="task-d1-m1")
    assert state(client)["clock"]["now"] == "09:07"
    saved = save(client)
    assert saved["clock"]["now"] == "09:37"
    same = save(client, saved["workflow"]["current"]["body"])
    assert same["clock"]["now"] == "09:37"
    assert post(client, "undo")["clock"]["now"] == "09:37"
    asked = post(client, "ask", question="EOD가 무슨 뜻인가요?")
    assert asked["questions"][-1]["at"] == asked["clock"]["now"] == "09:52"
    for _ in range(3):
        assert state(client)["clock"]["now"] == "09:52"


def test_walk_distance_is_accumulated_across_batches(client):
    start(client)
    before = state(client)["clock"]["minutes"]
    walk(client, [(800, 155), (800, 555)])  # 40px × 20칸
    assert state(client)["clock"]["minutes"] == before + 7.5
    assert client.session[office_mail.SESSION_KEY]["walk_remainder"] == pytest.approx(0)


@pytest.mark.parametrize("start_time,late", [("16:30", False), ("16:31", True)])
def test_deadline_uses_action_finish_and_exact_deadline_is_on_time(client, start_time, late):
    start(client)
    save(client)
    set_clock(client, start_time)
    reviewed = post(client, "request_review", work_version=1)
    assert reviewed["daily_tasks"][0]["timing"]["late"] is late
    previous_clock = reviewed["clock"]["now"]
    duplicate = post(client, "request_review", work_version=1)
    assert duplicate["clock"]["now"] == previous_clock


def test_late_submission_notice_is_recorded_once_and_survives_checkout(client):
    start(client)
    save(client)
    set_clock(client, "16:31")
    reviewed = post(client, "request_review", work_version=1)
    notices = [item for item in reviewed["messenger"] if item["kind"] == "deadline"]
    assert len(notices) == 1
    assert notices[0]["reply"] == "17:00 마감보다 늦은 17:01에 접수됐어요."
    assert post(client, "request_review", work_version=1)["messenger"] == reviewed["messenger"]
    checked = post(client, "end_day")
    assert checked["clock"]["summary"]["incomplete"] == 3
    assert checked["clock"]["summary"]["late"] == 1
    assert state(client)["messenger"] == reviewed["messenger"]
    post(client, "end_day", status=409)


def test_negative_feedback_and_lateness_are_distinct_events(client):
    start(client)
    save(client, "의미를 확인하지 않고 임의로 처리했습니다.")
    set_clock(client, "17:00")
    result = post(client, "request_review", work_version=1)
    assert result["workflow"]["review"]["status"] == "needs_revision"
    assert result["daily_tasks"][0]["timing"]["late"]
    assert [item["kind"] for item in result["messenger"]] == ["review", "deadline"]


@pytest.mark.parametrize("completed", [0, 1, 2, 3])
def test_checkout_counts_incomplete_tasks_and_allows_next_day(client, completed):
    start(client)
    for i in [1, 2, 0][:completed]:
        post(client, "select_task", target_mission_id=f"d1-m{i+1}")
        delivered = success_mail(client)
        if "report_sent" in delivered["workflow"]["allowed_actions"]:
            post(client, "report_sent")
    current = state(client)
    if not current["state"]["day_finished"]:
        current = post(client, "end_day")
    summary = current["clock"]["summary"]
    assert summary["completed"] == completed and summary["incomplete"] == 3 - completed
    assert summary["early"] is (completed == 3)
    assert current["state"]["coins"] == 100
    next_day = post(client, "next_day")
    assert next_day["clock"]["now"] == "09:00" and next_day["state"]["day"] == 2
    assert next_day["clock"]["day_summaries"]["1"] == summary
    assert post(client, "finish_intro")["daily_tasks"][0]["id"] == "d2-m1"


@pytest.mark.parametrize("action", ["save_work", "request_review", "send", "send_mail", "ask"])
def test_insufficient_time_does_not_finish_action_or_call_ai(client, monkeypatch, action):
    start(client)
    saved = save(client)
    set_clock(client, "17:55")
    before = state(client)
    monkeypatch.setattr(office_mail, "call_ai", lambda *args: pytest.fail("No time for AI"))
    monkeypatch.setattr(DemoWorkflowAI, "review", lambda *args: pytest.fail("No time for AI"))
    monkeypatch.setattr(DemoWorkflowAI, "recipient", lambda *args: pytest.fail("No time for AI"))
    result = post(client, action, work_version=1, subject="새 제목", body=saved["workflow"]["current"]["body"] + " 수정",
                  recipient="manager" if action == "send_mail" else "marketing",
                  request_id=uuid4().hex, question="EOD?")
    assert result["action_incomplete"]["action"] == action
    assert result["clock"]["now"] == "18:00" and result["state"]["day_finished"]
    assert result["workflow"] ["versions"] == before["workflow"]["versions"]
    assert result["workflow"]["reviews"] == before["workflow"]["reviews"]
    assert result["mail"] == before["mail"] and result["questions"] == before["questions"]


def test_action_that_finishes_exactly_at_eighteen_is_completed_before_checkout(client):
    start(client)
    set_clock(client, "17:30")
    result = save(client)
    assert result["workflow"]["current"]["version"] == 1
    assert "action_incomplete" not in result
    assert result["clock"]["now"] == "18:00" and result["clock"]["summary"]["incomplete"] == 3
    post(client, "save_work", status=409, work_version=1, subject="더 작성", body="퇴근 이후 작성할 수 없습니다.")


def test_unread_mail_is_not_marked_read_when_time_runs_out(client):
    start(client)
    set_clock(client, "17:58")
    result = post(client, "read", mail_id="task-d1-m2")
    assert result["action_incomplete"]["action"] == "read"
    assert not next(m for m in result["mail"] if m["id"] == "task-d1-m2")["read"]
    assert result["clock"]["now"] == "18:00"


def test_invalid_request_does_not_consume_time_even_near_checkout(client):
    start(client)
    save(client)
    set_clock(client, "17:55")
    before = state(client)
    post(client, "request_review", status=409, work_version=99)
    post(client, "save_work", status=400, work_version=1, subject="제목", body="짧음")
    assert state(client) == before


def test_ai_error_does_not_consume_game_time_and_is_reported_at_checkout(client, monkeypatch):
    start(client)
    save(client)
    before = state(client)["clock"]["minutes"]
    monkeypatch.setattr(DemoWorkflowAI, "review", lambda *args: {"status": "invalid", "reply": "오류"})
    failed = post(client, "request_review", work_version=1)
    assert failed["clock"]["minutes"] == before
    checked = post(client, "end_day")
    assert checked["clock"]["summary"]["tasks"][0]["system_delayed"]


def test_failed_composed_review_timestamps_use_the_unchanged_game_time(client, monkeypatch):
    start(client)
    monkeypatch.setattr(DemoWorkflowAI, "review", lambda *args: {"status": "invalid", "reply": "오류"})
    result = post(client, "send_mail", recipient="manager", work_version=0, request_id=uuid4().hex,
                  subject="검토 요청", body="업무 메일 검토를 요청드립니다.")
    assert result["operation_error"]
    assert result["clock"]["now"] == "09:07"
    assert result["workflow"]["current"]["at"] == result["workflow"]["review"]["at"] == "09:07"
    assert result["mail"][-1]["at"] == result["messenger"][-1]["at"] == "09:07"


def test_retry_feedback_cost_is_charged_only_when_reply_succeeds(client, monkeypatch):
    start(client)
    save(client)
    post(client, "request_review", work_version=1)
    original = DemoWorkflowAI.recipient
    monkeypatch.setattr(DemoWorkflowAI, "recipient", lambda *args: {"status": "invalid", "reply": "오류"})
    before = state(client)["clock"]["minutes"]
    failed = post(client, "send", work_version=1, recipient="marketing", cc=["assistant"], request_id=uuid4().hex)
    assert failed["clock"]["minutes"] == before
    monkeypatch.setattr(DemoWorkflowAI, "recipient", original)
    retried = post(client, "retry_delivery", work_version=1, delivery_id=failed["workflow"]["delivery"]["id"])
    assert retried["clock"]["minutes"] == before + 30
    duplicate = post(client, "retry_delivery", work_version=1, delivery_id=failed["workflow"]["delivery"]["id"])
    assert duplicate["clock"]["minutes"] == retried["clock"]["minutes"]


def test_no_rollover_and_all_twenty_one_tasks_recorded_with_zero_completions(client):
    start(client)
    save(client)
    for day in range(1, 8):
        ended = post(client, "end_day")
        assert ended["clock"]["summary"]["incomplete"] == 3
        if day < 7:
            post(client, "next_day")
            assigned = post(client, "finish_intro")
            assert assigned["workflow"]["current"] is None
            assert all(t["id"].startswith(f"d{day+1}-") for t in assigned["daily_tasks"])
            post(client, "select_task", status=409, target_mission_id="d1-m1")
    graduated = post(client, "graduate")
    assert graduated["state"]["complete"]
    assert graduated["state"]["day_progress"] == [0] * 7
    assert len(graduated["mail"]) == 21
    assert sum(len(s["tasks"]) for s in graduated["clock"]["day_summaries"].values()) == 21
    assert graduated["workflow_history"][0]["versions"][0]["version"] == 1


def test_clock_cannot_be_set_by_browser_and_stale_clock_request_is_rejected(client):
    start(client)
    before = state(client)
    result = post(client, "select_task", target_mission_id="d1-m2", game_minutes=0, now="00:00")
    assert result["clock"]["minutes"] == before["clock"]["minutes"]
    post(client, "ask", status=409, revision=before["state"]["revision"], question="EOD?")


def test_successful_retry_records_delivery_deadline_and_lateness(client, monkeypatch):
    start(client)
    post(client, "select_task", target_mission_id="d1-m3")
    post(client, "read", mail_id="task-d1-m3")
    save(client)
    post(client, "request_review", work_version=1)
    set_clock(client, "14:50")
    original = DemoWorkflowAI.recipient
    monkeypatch.setattr(DemoWorkflowAI, "recipient", lambda *args: {"status": "invalid", "reply": "오류"})
    failed = post(client, "send", work_version=1, recipient=state(client)["mission"]["to"],
                  cc=["assistant"], request_id=uuid4().hex)
    assert failed["clock"]["now"] == "14:50"
    assert failed["last_attempt"]["at"] == "14:50"
    monkeypatch.setattr(DemoWorkflowAI, "recipient", original)
    retried = post(client, "retry_delivery", work_version=1, delivery_id=failed["workflow"]["delivery"]["id"])
    assert retried["clock"]["now"] == "15:20"
    assert retried["last_attempt"]["at"] == retried["workflow"]["delivery"]["at"] == "14:50"
    assert [m["at"] for m in retried["messenger"] if m["kind"] in ("recipient_feedback", "deadline")] == ["15:20", "15:20"]
    assert retried["daily_tasks"][2]["timing"]["late"]


@pytest.mark.parametrize("start_time,completed", [("17:52:30", True), ("17:52:31", False)])
def test_fractional_read_cost_keeps_seconds_at_checkout_boundary(client, start_time, completed):
    start(client)
    set_clock(client, start_time)
    result = post(client, "read", mail_id="task-d1-m2")
    item = next(m for m in result["mail"] if m["id"] == "task-d1-m2")
    assert item["read"] is completed
    assert result["clock"]["now"] == "18:00"
    assert ("action_incomplete" not in result) is completed
