"""메일 전환의 핵심 규칙과 기존 게임과의 분리를 검증합니다."""

import json
from uuid import uuid4

import pytest
from django.test import Client
from django.urls import reverse

from experience.services import office_mail, office_workflow
from experience.services.office_game import SESSION_KEY as OLD_SESSION_KEY

pytestmark = pytest.mark.django_db


@pytest.fixture
def review_exercise(monkeypatch):
    """Explicit review rule for workflow tests, independent of the onboarding curriculum."""
    def enable(day=0):
        mission = office_mail.scenario()["days"][day]["missions"][0]
        monkeypatch.setitem(mission["workflow"], "approval_required", True)
        monkeypatch.setitem(mission["workflow"], "required_cc", ["assistant"])
        monkeypatch.setitem(mission["deadline"], "milestone", "request_review")
    return enable


@pytest.fixture
def approval_mission(review_exercise):
    review_exercise()


def state(client):
    response = client.get(reverse("experience:mail_state"))
    assert response.status_code == 200
    return response.json()


def post(client, action, status=200, **payload):
    current = state(client)
    if action == "report_sent":
        payload.setdefault("work_version", (current["workflow"]["current"] or {}).get("version", 0))
    response = client.post(reverse("experience:mail_action"), data=json.dumps({
        "action": action, "revision": current["state"]["revision"],
        "mission_id": current["mission"]["id"], **payload,
    }), content_type="application/json")
    assert response.status_code == status, response.content.decode()
    return response.json()


def start(client, gender="female"):
    post(client, "choose_character", gender=gender)
    current = post(client, "finish_intro")
    return post(client, "read", mail_id="task-" + current["mission"]["id"])


def success_mail(client):
    current = state(client)
    if current["workflow"]["phase"] == "completed":
        return current
    private = office_mail.scenario()["days"][current["state"]["day"] - 1]["missions"][current["state"]["mission_index"]]
    # 시연 규칙의 각 범주를 충족시키는 입력. 자연어 평가의 정확성을 주장하는 테스트가 아닙니다.
    body = "안녕하세요. " + " / ".join(group.split("|")[0] for group in private["must"])
    post(client, "read", mail_id="task-" + private["id"])
    saved = post(client, "save_work", subject="업무 내용 확인", body=body,
                 attachment_id=private["workflow"].get("required_attachment"),
                 work_version=(current["workflow"]["current"] or {}).get("version", 0))
    v = saved["workflow"]["current"]["version"]
    if private["workflow"]["approval_required"]:
        post(client, "request_review", work_version=v)
    return post(client, "send", recipient=current["mission"]["to"], work_version=v, request_id=uuid4().hex,
                cc=private["workflow"].get("required_cc", []))


def finish_day(client):
    for _ in range(3):
        success_mail(client)
        if "report_sent" in state(client)["workflow"]["allowed_actions"]:
            post(client, "report_sent")
        current = state(client)
        if current["state"]["day_finished"]:
            break
        current = post(client, "next")
    return current


def test_page_preserves_office_and_adds_mail_workspace(client):
    response = client.get(reverse("experience:office_page"))
    assert response.status_code == 200
    body = response.content.decode()
    assert 'id="office-canvas"' in body
    assert 'id="mail-workspace"' in body
    assert 'data-mail="compose">✏️ 메일쓰기</button>' in body
    assert '결과물 작성·전달' not in body
    assert "office_scene.js" in body and "office_mail.js" in body
    assert 'src="/static/js/office_rpg.js' not in body  # 두 게임의 이벤트를 중복 실행하지 않음


def test_home_entry_and_game_load_story_with_movement_assets(client):
    home_url = reverse("experience:home")
    game_url = reverse("experience:office_page")
    response = client.get("/")
    assert response.status_code == 302 and response.url == home_url
    home = client.get(home_url)
    assert home.status_code == 200
    assert f'href="{game_url}?start=1"' in home.content.decode()
    body = client.get(game_url).content.decode()
    assert f'data-home-url="{home_url}"' in body
    # 시작·스토리 그림과 맵 이동이 함께 동작하도록 의존 파일을 한 번씩 로드합니다.
    for script in ("office_scene", "office_world", "office_movement", "story_scene", "office_mail"):
        assert body.count(f'src="/static/js/{script}.js?') == 1
    assert body.index("office_world.js") < body.index("office_movement.js") < body.index("office_mail.js")
    assert body.index("story_scene.js") < body.index("office_mail.js")
    for css in ("office_mail", "office_space", "office_frame"):
        assert f"/static/css/{css}.css?" in body


def test_new_game_replaces_saved_character_only_after_explicit_action(client):
    saved = start(client)
    revision = saved["state"]["revision"]
    client.get(reverse("experience:office_page"), {"start": "1"})
    assert state(client) == saved

    post(client, "choose_character", status=409, gender="male")
    post(client, "start_new_game", status=400, gender="unknown")
    post(client, "start_new_game", status=409, gender="male", revision=revision - 1)
    assert state(client) == saved

    new_game = post(client, "start_new_game", gender="male")
    assert new_game["state"]["revision"] == revision + 1
    assert new_game["state"]["character"]["name"] == "영철"
    assert new_game["state"]["day"] == 1 and new_game["state"]["intro_pending"]
    assert new_game["mail"] == []


@pytest.mark.parametrize("gender,name", [("female", "영자"), ("male", "영철")])
def test_character_intro_task_and_unread_survive_reload(client, gender, name):
    data = post(client, "choose_character", gender=gender)
    assert data["state"]["character"]["name"] == name
    assert data["state"]["intro_pending"] and not data["mail"]
    data = post(client, "finish_intro")
    assert [item["folder"] for item in data["mail"]] == ["messenger"] * 3
    assert data["state"]["unread_count"] == 0
    assert data["state"]["messenger_unread_count"] == 3
    assert name in data["mail"][0]["body"]
    assert "금일 17:00까지" in data["mail"][0]["body"]
    assert "신규 안내 기획안_수정본.txt" in data["mail"][0]["body"]
    assert [item["from"] for item in data["mail"]] == ["manager", "assistant", "director"]
    assert data["scenes"][1]["speaker"] == "최 대리"
    simple_mail = next(task for task in data["daily_tasks"] if task["id"] == "d1-m2")
    assert not (simple_mail["approval_required"] or simple_mail["attachment_required"])
    assert simple_mail["cc_count"] == 1 and "김 팀장님은 CC" in data["mail"][1]["body"]
    assert "익일 다시 확인" in data["mail"][2]["body"]
    assert all(not task["approval_required"] for task in data["daily_tasks"])
    assert state(client)["mail"] == data["mail"]
    data = post(client, "read", mail_id=data["mail"][0]["id"])
    assert data["state"]["messenger_unread_count"] == 2
    assert post(client, "finish_intro")["mail"] == data["mail"]


def test_no_answer_rules_are_exposed(client):
    data = start(client)
    assert data["mission"]["reviewer"] == "manager"
    assert data["mission"]["to"] == "marketing"
    assert not {"must", "model", "mistake"}.intersection(data["mission"])
    assert "must" not in json.dumps(data)


def test_cannot_send_or_advance_before_intro(client):
    post(client, "send", status=409, recipient="manager", subject="확인", body="오늘 확인 후 전달하겠습니다.")
    post(client, "choose_character", gender="male")
    post(client, "next", status=409)
    post(client, "send", status=409, recipient="manager", subject="확인", body="오늘 확인 후 전달하겠습니다.")


def test_wrong_recipient_and_undo_preserve_both_messages(client):
    start(client)
    success_mail(client)
    v = state(client)["workflow"]["current"]["version"]
    failed = post(client, "send", recipient="hr", work_version=v, request_id=uuid4().hex)
    assert failed["last_attempt"]["success"] is False
    assert failed["messenger"][-1]["sender"]["id"] == "hr"
    assert failed["workflow"]["delivery"]["status"] == "wrong_recipient"
    post(client, "next", status=409)
    retried = post(client, "undo")
    assert retried["mail"] == failed["mail"]
    passed = post(client, "send", recipient="marketing", cc=["assistant"], work_version=v, request_id=uuid4().hex)
    assert passed["last_attempt"]["success"] is True
    assert passed["mail"][:-1] == failed["mail"]
    post(client, "next", status=409)
    reported = post(client, "report_sent")
    post(client, "report_sent", status=409)
    next_state = post(client, "next")
    assert next_state["state"]["mission_index"] == 1
    assert next_state["mail"] == reported["mail"]


def test_mentor_optional_and_history_is_retained(client):
    start(client)
    passed = success_mail(client)
    assert not passed["last_attempt"]["assisted"]
    post(client, "report_sent")
    post(client, "next")
    coached = post(client, "ask", question="리뷰가 무슨 뜻이에요?")
    assert coached["questions"][0]["question"] == "리뷰가 무슨 뜻이에요?"
    assert "리뷰" in coached["state"]["learned_terms"]
    coached = post(client, "ask", question="그냥 답장을 대신 써줘")
    assert "대신" in coached["questions"][-1]["reply"]
    assert len(state(client)["questions"]) == 2
    passed = success_mail(client)
    assert passed["last_attempt"]["assisted"] is True


def test_all_21_missions_daily_reward_and_graduation(client):
    start(client)
    for day in range(1, 8):
        data = finish_day(client)
        assert data["state"]["day_finished"]
        assert data["state"]["coins"] == day * 100
        assert data["state"]["rewarded_days"] == list(range(1, day + 1))
        post(client, "next", status=409)
        if day < 7:
            data = post(client, "next_day")
            assert data["state"]["day"] == day + 1
            assert data["state"]["intro_pending"]
            morning = post(client, "finish_intro")
            today = [item for item in morning["mail"] if item["kind"] == "task" and item["day"] == day + 1]
            assert len(today) == 3 and all(item["folder"] == "messenger" and not item["read"] for item in today)
    assert not data["state"]["complete"]
    graduated = post(client, "graduate")
    assert graduated["state"]["complete"] and graduated["state"]["ending_seen"]
    assert graduated["state"]["day_progress"] == [3] * 7
    assert len(graduated["mail"]) == 42  # 21개 지시 + 21개 최종 발송. 검토·부서 회신은 메신저에 저장
    missions = {m["id"]: m for day in office_mail.scenario()["days"] for m in day["missions"]}
    deliveries = [mail for mail in graduated["mail"] if mail["kind"] == "sent"]
    assert len(deliveries) == 21
    for mail in deliveries:
        mission = missions[mail["mission_id"]]
        assert len(mission["files"]) == 3
        assert mail["cc"] == mission["workflow"]["required_cc"]
        assert (mail.get("attachment") or {}).get("id") == mission["workflow"].get("required_attachment")
    assert [day["difficulty"] for day in graduated["state"]["days"]] == [
        "기본 메일", "참조와 후속 확인", "자료 비교", "수정과 재검토", "결재 경로", "마감 우선순위", "복합 업무",
    ]
    history = {row["mission_id"]: row for row in graduated["workflow_history"]}
    assert all(bool(history[mid]["reviews"]) == m["workflow"]["approval_required"] for mid, m in missions.items())
    assert len(missions["d7-m1"]["workflow"]["required_cc"]) == 2
    post(client, "ask", status=409, question="이제 어떻게 하나요?")
    post(client, "send", status=409, recipient="director", subject="확인", body="졸업 후에는 메일을 보낼 수 없습니다.")
    repeated = post(client, "graduate")
    assert repeated["state"]["coins"] == 700
    assert state(client)["mail"] == graduated["mail"]


def test_day_one_attachment_mail_requires_the_start_date_in_the_body(client):
    start(client)
    payload = {"recipient": "marketing", "subject": "안내 기획안 공유", "attachment_id": "d1-m1-revised"}
    incomplete = post(client, "send_mail", **payload, work_version=0, request_id=uuid4().hex,
                      body="신규 안내 기획안을 첨부해서 공유드립니다.")
    assert incomplete["workflow"]["phase"] == "revision_required"
    delivered = post(client, "send_mail", **payload, work_version=1, request_id=uuid4().hex,
                     body="신규 안내 기획안을 오늘 공유드립니다. 시행일은 다음 주 월요일입니다.")
    assert delivered["workflow"]["phase"] == "accepted"
    assert delivered["workflow"]["reviews"] == []


def test_day_one_distinguishes_todays_send_from_tomorrows_follow_up(client):
    start(client)
    post(client, "select_task", target_mission_id="d1-m3")
    post(client, "read", mail_id="task-d1-m3")
    payload = {"recipient": "director", "subject": "고객사 일정 안내", "attachment_id": "d1-m3-revised"}
    wrong = post(client, "send_mail", **payload, work_version=0, request_id=uuid4().hex,
                 body="고객사 일정은 미정이고 오늘 다시 확인하겠습니다.")
    assert wrong["workflow"]["phase"] == "revision_required"
    correct = post(client, "send_mail", **payload, work_version=1, request_id=uuid4().hex,
                   body="고객사 일정은 아직 확정되지 않았고 내일 다시 확인하겠습니다.")
    assert correct["workflow"]["phase"] == "accepted"


def test_day_four_review_gives_attachment_feedback_before_delivery(client):
    start(client)
    for _ in range(3):
        post(client, "end_day")
        post(client, "next_day")
        post(client, "finish_intro")
    post(client, "read", mail_id="task-d4-m1")
    task = office_mail.current_mission(client.session[office_mail.SESSION_KEY])
    draft = {"recipient": "manager", "subject": "기획 검토 요청", "body": " / ".join(g.split("|")[0] for g in task["must"]) + " 검토 부탁드립니다."}
    wrong = post(client, "send_mail", **draft, work_version=0, request_id=uuid4().hex,
                 attachment_id="d4-m1-draft")
    assert wrong["workflow"]["review"]["status"] == "needs_revision"
    assert "실행 단계" in wrong["messenger"][-1]["reply"]
    correct = post(client, "send_mail", **draft, work_version=1, request_id=uuid4().hex,
                   attachment_id="d4-m1-revised")
    assert correct["workflow"]["approved_version"] == 2


def test_cannot_skip_day_or_graduate_early(client):
    start(client)
    post(client, "next_day", status=409)
    post(client, "graduate", status=409)
    post(client, "undo", status=409)


def test_shop_uses_server_price_and_prevents_duplicate_purchase(client):
    start(client)
    post(client, "buy", status=409, item_id="plant", price=0)
    finish_day(client)
    data = post(client, "buy", item_id="plant", price=0, coins=999999)
    assert data["state"]["coins"] == 40
    assert data["state"]["purchased"] == ["plant"]
    post(client, "buy", status=409, item_id="plant")


def test_old_session_and_api_are_untouched_when_new_game_resets(client):
    old_response = client.get(reverse("experience:office_state"))
    assert old_response.status_code == 200
    old_state = client.session[OLD_SESSION_KEY]
    start(client)
    success_mail(client)
    data = post(client, "reset")
    assert data["state"]["character"] is None and not data["mail"]
    assert client.session[OLD_SESSION_KEY] == old_state
    assert client.get(reverse("experience:office_state")).json() == old_response.json()


def test_separate_browsers_do_not_share_mail(client):
    start(client)
    success_mail(client)
    other = Client()
    assert state(other)["state"]["character"] is None
    assert not state(other)["mail"]


def test_questions_go_to_ai_senior(client):
    start(client)
    post(client, "chat", status=400, text="그다음에는요?")
    result = post(client, "ask", question="EOD가 무슨 뜻이에요?")
    assert not result["messenger"]
    assert result["questions"][-1]["question"] == "EOD가 무슨 뜻이에요?"


@pytest.mark.parametrize("backend", ["DemoMailAI", "ModelMailAI"])
def test_senior_explains_fyi_typo_in_selected_task(client, settings, backend):
    settings.OFFICE_MAIL_AI_BACKEND = f"experience.services.mail_ai.{backend}"
    start(client)
    post(client, "end_day")
    post(client, "next_day")
    post(client, "finish_intro")
    post(client, "select_task", target_mission_id="d2-m2")
    result = post(client, "ask", question="FIY가 무슨 뜻이에요?")
    reply = result["questions"][-1]["reply"]
    assert all(word in reply for word in ("FIY", "FYI", "참고용", "인사·총무팀", "최 대리", "안 읽은 사람"))
    assert "FYI" in result["state"]["learned_terms"]
    deadline = post(client, "ask", question="FYI 메일은 몇 시까지 보내요?")
    assert "11:00" in deadline["questions"][-1]["reply"]


def test_messenger_routes_replies_and_keeps_them_out_of_mail(client, monkeypatch):
    initial = start(client)
    calls = []

    def chat(context):
        calls.append(context)
        return {"reply": "어떤 항목이 필요한지 알려 주세요."}

    monkeypatch.setattr(office_mail, "call_ai", lambda method, context: chat(context))
    post(client, "chat", peer="marketing", text="결과물 형식을 확인하고 싶어요.")
    post(client, "chat", peer="hr", text="사내 절차를 문의하고 싶어요.")
    result = post(client, "chat", peer="marketing", text="표로 보내도 될까요?")

    assert [m["sender"]["id"] for m in result["messenger"]] == ["marketing", "hr", "marketing"]
    assert calls[-1]["history"] == [{"message": calls[0]["message"], "reply": result["messenger"][0]["reply"]}]
    assert result["mail"] == initial["mail"]
    assert result["workflow"] == initial["workflow"]
    assert state(client)["messenger"] == result["messenger"]
    switched = post(client, "select_task", target_mission_id=initial["daily_tasks"][1]["id"])
    assert switched["messenger_history"] == result["messenger"]


def test_old_task_messages_move_to_messenger_without_losing_read_status(client):
    previous = start(client)
    session = client.session
    stored = session[office_mail.SESSION_KEY]
    old_task = dict(stored["mail"][0], folder="inbox", at="2026-11-22 14:14",
                    body="기획안을 디벨롭해 주세요.\n\n검토 담당: 김 팀장\n최종 전달 대상: 마케팅팀\n마감: 17:00까지 팀장 검토 요청")
    stored["mail"] = [old_task]
    session[office_mail.SESSION_KEY] = stored
    session.save()

    current = state(client)
    assert current["mail"][0] == previous["mail"][0]
    assert current["state"]["unread_count"] == 0
    assert current["state"]["messenger_unread_count"] == 2
    assert current["state"]["mission_index"] == previous["state"]["mission_index"]
    assert state(client)["mail"] == current["mail"]


def test_legacy_wall_clock_is_hidden_across_mail_and_workflow_records(client, approval_mission):
    start(client)
    success_mail(client)
    post(client, "report_sent")
    post(client, "ask", question="EOD가 무슨 뜻이에요?")

    session = client.session
    stored = session[office_mail.SESSION_KEY]
    workflow = stored["workflows"]["d1-m1"]
    records = [*stored["mail"], *stored["questions"], *stored["messenger"],
               *workflow["versions"], *workflow["reviews"], *workflow["deliveries"], workflow["report"]]
    for item in records:
        item["at"] = "2026-11-22 14:14"
    session[office_mail.SESSION_KEY] = stored
    session.save()

    current = state(client)
    assert [m["at"] for m in current["mail"] if m["kind"] == "task"] == ["09:00"] * 3
    assert current["last_attempt"]["at"] is None
    assert all(m["at"] is None for m in current["mail"] if m["kind"] != "task")
    assert all(m["at"] is None for m in current["messenger"] + current["questions"])
    for key in ("current", "review", "delivery", "report"):
        assert current["workflow"][key]["at"] is None
    assert current["workflow_history"][0]["report"]["at"] is None
    assert current["workflow"]["phase"] == "completed"


def test_existing_task_moves_to_updated_sender_without_becoming_unread(client):
    start(client)
    session = client.session
    stored = session[office_mail.SESSION_KEY]
    stored["mail"][1].update({"from": "manager", "read": True})
    session[office_mail.SESSION_KEY] = stored
    session.save()

    current = state(client)
    assert current["mail"][1]["from"] == "assistant"
    assert current["mail"][1]["read"] is True
    assert current["state"]["messenger_unread_count"] == 1


def test_direct_mail_requires_configured_cc(client):
    start(client)
    post(client, "end_day")
    post(client, "next_day")
    post(client, "finish_intro")
    post(client, "read", mail_id="task-d2-m1")
    payload = {"subject": "고객사 메일 초안", "body": "고객사 메일의 회신 기한이 명확한지 검토 부탁드립니다.",
               "attachment_id": "customer-mail-revised"}
    delivery = {**payload, "recipient": "marketing", "work_version": 0, "request_id": uuid4().hex}
    post(client, "send_mail", status=400, **delivery, cc=["marketing"])
    post(client, "send_mail", status=400, **delivery, cc=["unknown"])
    missing = post(client, "send_mail", **delivery, cc=["hr"])
    assert missing["workflow"]["phase"] == "missing_cc"
    assert missing["messenger"][-1]["sender"]["id"] == "marketing"
    assert "최 대리" in missing["messenger"][-1]["reply"]
    post(client, "report_sent", status=409)
    post(client, "send_mail", status=409, **delivery, cc=["assistant"])

    delivery["request_id"] = uuid4().hex
    delivery["work_version"] = 1
    corrected = post(client, "send_mail", **delivery, cc=["hr", "assistant"])
    assert corrected["workflow"]["phase"] == "accepted"
    assert corrected["workflow"]["reviews"] == []
    assert corrected["mail"][-1]["cc"] == ["assistant", "hr"]
    assert state(client)["mail"] == corrected["mail"]
    repeated = post(client, "send_mail", **delivery, cc=["assistant", "hr"])
    assert repeated["mail"] == corrected["mail"]


def test_work_file_preview_delivery_and_attachment_version_requirements(client, review_exercise):
    review_exercise(day=1)
    start(client)
    post(client, "end_day")
    post(client, "next_day")
    data = post(client, "finish_intro")
    files = {file["id"]: file for file in data["work_files"]}
    assert len(files) == 3
    assert "회신해 주세요" in files["customer-mail-revised"]["body"]
    assert "required_attachment" not in data["workflow"]
    post(client, "read", mail_id="task-d2-m1")
    question = post(client, "chat", peer="manager", text="어떤 파일인지 확인해도 될까요?")
    assert "고객사 안내 메일_수정본.txt" in question["messenger"][-1]["reply"]
    message = {"subject": "고객사 안내 메일", "body": "고객사 메일의 회신 기한이 명확한지 검토 부탁드립니다."}

    def send(recipient, version, filename, status=200, request_id=None):
        return post(client, "send_mail", status=status, **message, recipient=recipient,
                    work_version=version, attachment_id=filename,
                    cc=["assistant"] if recipient == "marketing" else [],
                    request_id=request_id or uuid4().hex)

    send("manager", 0, "unknown", status=400)
    send("manager", 0, None)
    missing = send("marketing", 1, None)
    assert missing["workflow"]["phase"] == "attachment_required"
    assert "빠졌어요" in missing["messenger"][-1]["reply"]
    send("manager", 1, "customer-mail-final")
    wrong = send("marketing", 2, "customer-mail-final")
    assert wrong["workflow"]["phase"] == "attachment_required"
    assert "수정 사항" in wrong["messenger"][-1]["reply"]
    changed = send("marketing", 2, "customer-mail-revised")
    assert changed["workflow"]["phase"] == "approval_required"
    approved = send("manager", 3, "customer-mail-revised")
    assert approved["workflow"]["approved_version"] == 3
    token = uuid4().hex
    accepted = send("marketing", 3, "customer-mail-revised", request_id=token)
    assert accepted["workflow"]["phase"] == "accepted"
    assert accepted["mail"][-1]["attachment"] == files["customer-mail-revised"]
    send("marketing", 3, "customer-mail-draft", status=409, request_id=token)
    assert state(client)["mail"] == accepted["mail"]


def test_can_send_to_any_contact_without_marking_the_instruction_read(client):
    post(client, "choose_character", gender="female")
    post(client, "finish_intro")
    payload = {"subject": "신규 안내 기획안 공유", "body": "기획안을 오늘 공유드립니다. 다음 주 월요일에 시행합니다.",
               "attachment_id": "d1-m1-revised"}
    wrong = post(client, "send_mail", **payload, recipient="hr", work_version=0, request_id=uuid4().hex)
    assert wrong["workflow"]["phase"] == "wrong_recipient"
    assert wrong["last_attempt"]["to"] == "hr"
    delivered = post(client, "send_mail", **payload, recipient="marketing", work_version=1, request_id=uuid4().hex)
    assert delivered["workflow"]["phase"] == "accepted"
    task = next(mail for mail in delivered["mail"] if mail["id"] == "task-d1-m1")
    assert not task["read"]
    confirmed = post(client, "read", mail_id=task["id"])
    assert next(mail for mail in confirmed["mail"] if mail["id"] == task["id"])["read"]


def test_composed_mail_runs_review_delivery_and_report(client, approval_mission):
    post(client, "choose_character", gender="female")
    current = post(client, "finish_intro")
    mission = office_mail.current_mission(client.session[office_mail.SESSION_KEY])
    body = "안녕하세요. " + " / ".join(group.split("|")[0] for group in mission["must"])
    payload = {"recipient": current["mission"]["reviewer"], "subject": "기획안 검토 요청",
               "body": body, "attachment_id": mission["workflow"]["required_attachment"],
               "work_version": 0, "request_id": uuid4().hex}
    post(client, "read", mail_id="task-" + mission["id"])

    review = post(client, "send_mail", **payload)
    assert review["workflow"]["phase"] == "approved"
    assert review["mail"][-1]["purpose"] == "review"
    assert review["sent_id"] == review["mail"][-1]["id"]
    assert review["messenger"][-1]["kind"] == "review"
    assert review["messenger"][-1]["read"] is False
    seen = post(client, "read_receipts", peer=current["mission"]["reviewer"])
    assert seen["messenger"][-1]["read"] is True
    assert seen["clock"] == review["clock"]
    assert review["clock"]["now"] == "10:07"
    assert review["workflow"]["current"]["at"] == "09:37"
    assert review["mail"][-1]["at"] == review["workflow"]["review"]["at"] == review["messenger"][-1]["at"] == "10:07"
    assert review["daily_tasks"][0]["timing"]["submitted_at"] == review["clock"]["minutes"]
    repeated_review = post(client, "send_mail", **payload)
    assert repeated_review["mail"] == review["mail"]
    assert repeated_review["clock"] == review["clock"]

    payload.update(recipient=current["mission"]["to"], work_version=1, request_id=uuid4().hex)
    payload.update(subject="승인받은 기획안 공유드립니다", body="팀장님 검토를 받은 기획안을 공유드립니다.")
    payload["cc"] = mission["workflow"]["required_cc"]
    delivered = post(client, "send_mail", **payload)
    assert delivered["workflow"]["phase"] == "accepted"
    assert delivered["last_attempt"]["id"] == delivered["sent_id"]
    assert delivered["last_attempt"]["subject"] == payload["subject"]
    assert delivered["last_attempt"]["body"] == payload["body"]
    assert delivered["workflow"]["versions"] == review["workflow"]["versions"]
    assert delivered["workflow"]["approved_version"] == delivered["last_attempt"]["work_version"] == 1
    repeated_delivery = post(client, "send_mail", **payload)
    assert repeated_delivery["mail"] == delivered["mail"]
    assert delivered["clock"]["now"] == "10:37"
    assert delivered["last_attempt"]["at"] == delivered["workflow"]["delivery"]["at"] == delivered["messenger"][-1]["at"] == "10:37"
    assert delivered["messenger"][-1]["sender"]["id"] == current["mission"]["to"]
    assert delivered["messenger"][-1]["read"] is False

    payload.update(recipient=current["mission"]["reviewer"], request_id=uuid4().hex,
                   subject="노티 완료 보고", body="업무 메일을 발송했고 담당 부서의 정상 수신을 확인했습니다.")
    post(client, "send_mail", status=409, **payload)
    reported = post(client, "report_sent")
    assert reported["workflow"]["phase"] == "completed"
    assert reported["workflow"]["current"] == delivered["workflow"]["current"]
    assert reported["last_attempt"]["reported"]
    assert reported["mail"][-1]["purpose"] == "delivery"
    assert reported["messenger"][-1]["kind"] == "report"
    assert reported["clock"]["now"] == "10:52"
    assert reported["mail"][-1]["at"] == "10:37"
    assert reported["workflow"]["report"]["at"] == reported["messenger"][-1]["at"] == "10:52"
    assert reported["daily_tasks"][0]["timing"]["completed_at"] == reported["clock"]["minutes"]
    assert post(client, "next")["state"]["mission_index"] == 1


def test_stale_revision_and_old_mission_are_rejected(client):
    old = start(client)
    success_mail(client)
    response = client.post(reverse("experience:mail_action"), data=json.dumps({
        "action": "next", "revision": old["state"]["revision"], "mission_id": old["mission"]["id"],
    }), content_type="application/json")
    assert response.status_code == 409
    post(client, "next", status=409, mission_id="d7-m3")
    assert state(client)["state"]["mission_index"] == 0


def test_ai_failure_does_not_partially_save_mail(client, monkeypatch):
    before = start(client)

    class BrokenAI:
        def coach(self, context):
            context["history"].append({"id": "must-not-save"})
            raise RuntimeError("provider failed")

    monkeypatch.setattr(office_mail, "ai_backend", lambda: BrokenAI())
    response = client.post(reverse("experience:mail_action"), data=json.dumps({
        "action": "ask", "revision": before["state"]["revision"], "mission_id": before["mission"]["id"],
        "question": "업무 조건을 확인해 주세요.",
    }), content_type="application/json")
    assert response.status_code == 503
    assert client.session[office_mail.SESSION_KEY]["mail"] == before["mail"]
    assert client.session[office_mail.SESSION_KEY]["revision"] == before["state"]["revision"]


@pytest.mark.parametrize("reply", [{"reply": "", "status": "approved"}, {"reply": "확인", "status": True}, {"reply": "확인", "status": "accepted"}])
def test_invalid_ai_output_cannot_pass_mission(client, monkeypatch, reply, approval_mission):
    start(client)
    saved = post(client, "save_work", work_version=0, subject="결과물", body="오늘 확인 후 공유하겠습니다.")

    class InvalidAI:
        def review(self, context):
            return reply

    monkeypatch.setattr(office_workflow, "backend", lambda: InvalidAI())
    # 상태 조회에 표시하는 AI 모드 정보도 명시합니다.
    InvalidAI.mode, InvalidAI.label = "test", "검증용"
    result = post(client, "request_review", work_version=saved["workflow"]["current"]["version"])
    assert result["workflow"]["review"]["status"] == "error"
    assert not result["workflow"]["approved_version"]
    post(client, "next", status=409)


def test_demo_day_preview_preserves_records_and_prevents_repeat_reward(client):
    start(client)
    finish_day(client)
    before = state(client)
    jumped = post(client, "preview_day", day=7)
    assert jumped["state"]["day"] == 7 and jumped["state"]["intro_pending"]
    assert jumped["mail"] == before["mail"]
    post(client, "preview_day", day=1)
    post(client, "finish_intro")
    after = finish_day(client)
    assert after["state"]["coins"] == 100
    assert after["state"]["rewarded_days"] == [1]


@pytest.mark.parametrize("payload", [None, [], "invalid", {"action": "reset", "revision": True}])
def test_invalid_json_values_return_400_or_409(client, payload):
    response = client.post(reverse("experience:mail_action"), data=json.dumps(payload), content_type="application/json")
    assert response.status_code in (400, 409)


def test_csrf_is_required_and_body_is_validated():
    client = Client(enforce_csrf_checks=True)
    client.get(reverse("experience:office_page"))
    path = reverse("experience:mail_action")
    assert client.post(path, data="{}", content_type="application/json").status_code == 403
    token = client.cookies["csrftoken"].value
    assert client.post(path, data="{", content_type="application/json", HTTP_X_CSRFTOKEN=token).status_code == 400
    assert client.post(path, data="x" * 16001, content_type="application/json", HTTP_X_CSRFTOKEN=token).status_code == 413
    assert client.post(path, data="text", content_type="text/plain", HTTP_X_CSRFTOKEN=token).status_code == 415


def test_root_redirects_to_home_and_home_links_to_game(client):
    response = client.get("/")
    assert response.status_code == 302 and response["Location"] == reverse("experience:home")
    home = client.get(reverse("experience:home"))
    assert home.status_code == 200
    assert f'href="{reverse("experience:office_page")}?start=1"' in home.content.decode()
