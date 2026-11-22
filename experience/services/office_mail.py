"""문해메일의 서버 규칙. 기존 office_game.py와 기존 게임 세션은 변경하지 않습니다.

URL → views/office_mail.py → 이 서비스 → Django 익명 세션 순서로 동작합니다.
브라우저는 입력만 보내고, 판정·DAY·일급·메일함은 서버에서 결정합니다.
"""

import copy
import json
import logging
import re
import time
from datetime import timedelta
from functools import lru_cache
from uuid import uuid4

from django.conf import settings
from django.contrib.sessions.models import Session
from django.utils import timezone
from django.utils.http import http_date
from django.utils.module_loading import import_string

from experience.services.office_game import GameError, SHOP_ITEMS, clean_text
from experience.ai.agent import OfficeAgent
from experience.ai.client import AgentError, ModelClient
from experience.services import office_space, office_time, office_workflow

logger = logging.getLogger(__name__)
SESSION_KEY = "office_mail_game_v1"

CONTACTS = (
    {"id": "manager", "name": "김 팀장", "emoji": "🧑‍💼", "address": "teamlead@munhae.example", "description": "지시·업무 맥락"},
    {"id": "director", "name": "유 부장", "emoji": "👨🏻‍💼", "address": "director@munhae.example", "description": "보고·결재"},
    {"id": "assistant", "name": "최 대리", "emoji": "👩‍💼", "address": "mentor@munhae.example", "description": "검토·피드백"},
    {"id": "marketing", "name": "마케팅팀", "emoji": "👩🏻‍💻", "address": "marketing@munhae.example", "description": "부서 협업"},
    {"id": "hr", "name": "인사·총무팀", "emoji": "🧑‍💼", "address": "people@munhae.example", "description": "사내 절차"},
)
PEOPLE = {person["id"]: person for person in CONTACTS}
CHARACTERS = {
    "female": {"name": "영자", "gender": "female", "emoji": "👩🏻‍💼", "address": "youngja@munhae.example"},
    "male": {"name": "영철", "gender": "male", "emoji": "👨🏻‍💼", "address": "youngcheol@munhae.example"},
}


# 꾸미기 소품을 놓을 수 있는 자리(지도 좌표, 소품 그림의 가운데). 첫 자리가 기본 자리입니다.
# 화면(office_scene.js)은 이 좌표에 소품을 그리고, 서버는 고른 자리 ID만 저장합니다.
# 바닥에 두는 소품(화분·조명·소파)은 지도 가구·벽과 겹치지 않는 빈 바닥만 자리로 둡니다(test_office_decor.py).
DECOR_SLOTS = {
    "plant": (
        {"id": "desk-right", "label": "개발팀 · 내 자리 오른쪽", "x": 666, "y": 290},
        {"id": "manager-side", "label": "개발팀 · 팀장님 자리 앞", "x": 360, "y": 150},
        {"id": "meeting-floor", "label": "회의실 · 테이블 앞", "x": 1240, "y": 280},
        {"id": "marketing-floor", "label": "마케팅팀 · 자료함 옆", "x": 360, "y": 630},
        {"id": "pantry-sofa-side", "label": "탕비실 · 소파 옆", "x": 1530, "y": 820},
    ),
    "art": (
        {"id": "meeting-wall", "label": "회의실 · 오른쪽 벽", "x": 1417, "y": 76},
        {"id": "office-wall", "label": "개발팀 · 화이트보드 옆 벽", "x": 275, "y": 76},
        {"id": "marketing-wall", "label": "마케팅팀 · 오른쪽 벽", "x": 600, "y": 410},
        {"id": "hr-wall", "label": "인사·총무팀 · 오른쪽 벽", "x": 1250, "y": 410},
    ),
    "rug": (
        {"id": "desk-floor", "label": "개발팀 · 내 자리 아래", "x": 510, "y": 268},
        {"id": "meeting-floor", "label": "회의실 · 테이블 앞", "x": 1210, "y": 273},
        {"id": "marketing-floor", "label": "마케팅팀 · 가운데", "x": 330, "y": 573},
        {"id": "hr-floor", "label": "인사·총무팀 · 소파 앞", "x": 1110, "y": 565},
        {"id": "pantry-floor", "label": "탕비실 · 테이블 앞", "x": 1050, "y": 913},
    ),
    "desk-clock": (
        {"id": "my-desk", "label": "개발팀 · 내 책상", "x": 453, "y": 274},
        {"id": "manager-desk", "label": "개발팀 · 팀장님 책상", "x": 290, "y": 165},
        {"id": "meeting-table", "label": "회의실 · 회의 테이블", "x": 1360, "y": 195},
        {"id": "hr-desk", "label": "인사·총무팀 · 책상", "x": 1040, "y": 500},
    ),
    "lamp": (
        {"id": "desk-left", "label": "개발팀 · 내 자리 왼쪽", "x": 375, "y": 270},
        {"id": "meeting-corner", "label": "회의실 · 입구 쪽", "x": 1008, "y": 150},
        {"id": "hr-sofa-side", "label": "인사·총무팀 · 소파 옆", "x": 933, "y": 615},
        {"id": "pantry-tables", "label": "탕비실 · 테이블 사이", "x": 1048, "y": 950},
    ),
    # 새 소파 한 개를 빈 바닥에 놓는다. 정면·뒤는 120×56, 옆(왼쪽·오른쪽)은 56×84라 두 크기가 다 들어가는 자리만 둔다.
    "sofa": (
        {"id": "pantry-open", "label": "탕비실 · 오른쪽 빈자리", "x": 1330, "y": 880},
        {"id": "meeting-front", "label": "회의실 · 테이블 앞", "x": 1160, "y": 265},
        {"id": "marketing-middle", "label": "마케팅팀 · 가운데", "x": 380, "y": 560},
        {"id": "hr-open", "label": "인사·총무팀 · 왼쪽 빈자리", "x": 940, "y": 500},
        {"id": "manager-front", "label": "개발팀 · 팀장님 자리 앞", "x": 290, "y": 265},
    ),
}
# 방향을 돌릴 수 있는 소품과 방향(바라보는 쪽). 첫 방향이 기본(정면)입니다.
DECOR_ROTATABLE = {"sofa"}
FACINGS = ("down", "right", "up", "left")
FACING_LABELS = {"down": "정면", "right": "오른쪽", "up": "뒤쪽", "left": "왼쪽"}


def _chosen(state, item_id):
    """저장된 자리: 예전 형식(자리 ID 문자열)과 새 형식({slot, facing})을 모두 읽습니다."""
    raw = (state.get("placements") or {}).get(item_id)
    if isinstance(raw, dict):
        return raw.get("slot"), raw.get("facing")
    return raw, None


def placements(state):
    """산 소품마다 지금 놓인 자리(와 돌릴 수 있는 소품은 방향). 고르지 않았으면 첫 자리·정면입니다."""
    result = {}
    for item_id in state["purchased"]:
        slots = DECOR_SLOTS.get(item_id)
        if not slots:
            continue
        slot_id, facing = _chosen(state, item_id)
        slot = next((s for s in slots if s["id"] == slot_id), slots[0])
        result[item_id] = {"slot": slot["id"], "label": slot["label"], "x": slot["x"], "y": slot["y"]}
        if item_id in DECOR_ROTATABLE:
            result[item_id]["facing"] = facing if facing in FACINGS else FACINGS[0]
    return result


def keep_session(request, response):
    """마지막 접속·저장 시점부터 SESSION_COOKIE_AGE(기본 14일) 동안 진행 기록을 유지합니다.

    게임 행동은 다른 탭의 저장을 덮어쓰지 않도록 save_state에서 DB를 직접 비교·갱신하므로
    Django가 만료일과 쿠키 수명을 늘려 주지 않습니다. 그래서 응답마다 만료일만 따로 늘리고
    세션 쿠키도 같은 수명으로 다시 보냅니다. 저장 내용(session_data)은 건드리지 않습니다.
    """
    key = request.session.session_key
    if not key or request.session.modified:
        # 새 세션이나 일반 저장은 SessionMiddleware가 만료일과 쿠키를 새로 정합니다.
        return response
    age = settings.SESSION_COOKIE_AGE
    Session.objects.filter(session_key=key).update(expire_date=timezone.now() + timedelta(seconds=age))
    response.set_cookie(
        settings.SESSION_COOKIE_NAME, key, max_age=age, expires=http_date(time.time() + age),
        domain=settings.SESSION_COOKIE_DOMAIN, path=settings.SESSION_COOKIE_PATH,
        secure=settings.SESSION_COOKIE_SECURE or None, httponly=settings.SESSION_COOKIE_HTTPONLY or None,
        samesite=settings.SESSION_COOKIE_SAMESITE,
    )
    return response


@lru_cache(maxsize=1)
def scenario():
    return json.loads((settings.SCENARIOS_DIR / "office_mail_v1.json").read_text(encoding="utf-8"))


def initial_state():
    return {
        "version": 1, "revision": 0, "character": None, "day": 1, "mission_index": 0,
        "seen_days": [], "day_finished": False, "complete": False, "ending_seen": False,
        "mail": [], "questions": [], "learned_terms": [], "log": [],
        "coins": 0, "rewarded_days": [], "purchased": [], "placements": {}, "workflows": {},
        **office_space.defaults(), **office_time.defaults(),
    }


def save_state(request, state, expected_revision=None, compare=False):
    if compare and request.session.session_key:
        # 느린 AI 응답이나 다른 탭의 요청이 최신 DB 세션을 덮어쓰지 않도록 비교 후 갱신합니다.
        from django.contrib.sessions.models import Session
        row = Session.objects.filter(session_key=request.session.session_key, expire_date__gt=timezone.now()).first()
        saved = row.get_decoded() if row else {}
        if not row or saved.get(SESSION_KEY, {}).get("revision") != expected_revision:
            request.session.modified = False
            raise GameError("다른 화면에서 기록이 바뀌었어요. 새로 확인한 뒤 다시 시도해 주세요.", 409)
        saved[SESSION_KEY] = state
        changed = Session.objects.filter(pk=row.pk, session_data=row.session_data).update(
            session_data=request.session.encode(saved))
        if not changed:
            request.session.modified = False
            raise GameError("다른 요청이 먼저 처리됐어요. 현재 상태를 확인해 주세요.", 409)
        request.session[SESSION_KEY] = state
        request.session.modified = False
        return
    request.session[SESSION_KEY] = state
    request.session.modified = True


def load_state(request):
    state = request.session.get(SESSION_KEY)
    if not isinstance(state, dict) or state.get("version") != 1:
        state = initial_state()
        save_state(request, state)
    # 기능 추가 전 세션에는 새 항목만 채우고 기존 메일·진도는 보존합니다.
    map_changed = state.get("map_version") != office_space.office_map()["version"]
    missing = {key: value for key, value in {**office_space.defaults(), **office_time.defaults()}.items() if key not in state}
    legacy_tasks = [item for item in state["mail"] if item["kind"] == "task" and item["folder"] == "inbox"]
    instructions_changed = refresh_task_instructions(state)
    if missing or map_changed or legacy_tasks or instructions_changed:
        state.update(missing)
        for item in legacy_tasks:
            item["folder"] = "messenger"
        if state["character"] and state["day"] in state["seen_days"]:
            add_daily_tasks(state)
        if map_changed:
            # 이전 복도 좌표에 갇히지 않도록 위치만 옮겨 학습 기록을 보존합니다.
            state["position"] = dict(office_space.office_map()["spawn"])
            state["map_version"] = office_space.office_map()["version"]
        state["revision"] += 1
        save_state(request, state)
    return state


def current_mission(state):
    return scenario()["days"][state["day"] - 1]["missions"][state["mission_index"]]


def add_log(state, text):
    state["log"].append(f"DAY {state['day']} · {text}")
    state["log"] = state["log"][-100:]


def add_daily_tasks(state):
    for mission in office_time.tasks(state, scenario()):
        add_task(state, mission)


def task_instruction(state, mission):
    return mission["prompt"].replace("영자/영철", state["character"]["name"])


def refresh_task_instructions(state):
    if not state["character"]:
        return False
    tasks = {item["mission_id"]: item for item in state["mail"] if item["kind"] == "task"}
    changed = False
    for day in scenario()["days"]:
        for mission in day["missions"]:
            item = tasks.get(mission["id"])
            if item is None:
                continue
            body = task_instruction(state, mission)
            if (item["from"], item["body"], item.get("deadline")) != (mission["from"], body, mission["deadline"]):
                item.update({"from": mission["from"], "body": body, "deadline": mission["deadline"]})
                changed = True
    return changed


def add_task(state, mission):
    mail_id = "task-" + mission["id"]
    if any(item["id"] == mail_id for item in state["mail"]):
        return
    state["mail"].append({
        "id": mail_id, "kind": "task", "folder": "messenger", "from": mission["from"], "to": "me",
        "subject": f"[DAY {state['day']}] {mission['task']}",
        "body": task_instruction(state, mission),
        "day": state["day"], "mission_id": mission["id"], "read": False, "at": office_time.rules()["start"],
        "deadline": mission["deadline"],
    })


def attempts(state, mission_id=None):
    return [item for item in state["mail"] if item["kind"] == "sent"
            and item.get("purpose", "delivery") == "delivery"
            and (mission_id is None or item["mission_id"] == mission_id)]


def latest_attempt(state):
    records = attempts(state, current_mission(state)["id"])
    return records[-1] if records else None


# 짧은 진행 질문만 직접 처리한다. 업무 용어나 조건을 묻는 문장은 자유 대화로 보낸다.
PROGRESS_QUESTION = re.compile(
    r"(?:팀장님)?(?:그럼|그러면)?(?:이제|지금)?(?:이업무는?|업무가|업무는|제가|저는)?"
    r"(?:다된건가요|다됐나요|다했나요|끝났나요|끝난건가요|완료됐나요|완료된건가요|완료인가요|"
    r"어디까지(?:했나요|됐나요)|다음(?:단계)?(?:는요|가뭔가요|는뭔가요|는뭐예요)|"
    r"(?:다음에|다음엔)?(?:뭘|뭐|무엇을)(?:하면되나요|해야하나요|하죠|할까요)|어떻게진행하면되나요)"
)


def progress_reply(progress, recipient):
    phase = progress["phase"]
    if phase == "completed":
        return "완료 보고까지 끝났어요. 다음 업무로 넘어가세요."
    if "report_sent" in progress["allowed_actions"]:
        return f"{recipient}의 회신까지 받았어요. 이제 팀장에게 완료 보고해 주세요."
    if phase in ("revision_required", "needs_information"):
        return "보완할 부분이 있어요. 최근 회신에서 짚은 내용을 반영해 수정본을 저장해 주세요."
    if phase == "missing_cc":
        return "최근 회신을 확인하고 필요한 참조자를 추가해서 다시 보내 주세요."
    if phase == "attachment_required":
        return "자료함에서 요청한 파일을 확인해 주세요. 첨부를 바꾸면 팀장 검토를 다시 받아야 해요."
    if phase == "error":
        return "부서 회신을 받지 못했어요. 저장된 발송 건의 회신을 다시 요청해 주세요."
    if phase == "review_error":
        return "검토 응답을 받지 못했어요. 현재 버전으로 다시 검토를 요청해 주세요."
    if not progress["current"]:
        return "아직 저장된 결과물이 없어요. 업무 내용을 작성하고 저장해 주세요."
    if not progress["approval_required"]:
        return f"팀장 검토 단계 없이 {recipient}에게 바로 메일을 보내면 돼요."
    if progress["approved_version"]:
        return f"현재 버전을 전달할 수 있어요. 받는 사람을 확인하고 {recipient}에게 보내 주세요."
    return "현재 버전은 아직 승인되지 않았어요. 팀장에게 검토를 요청해 주세요."


def manager_reply(state, question):
    task = current_mission(state)
    rules = task["workflow"]
    if rules.get("attachment_hint") and re.search(r"첨부|파일|자료함|수정본|최종본|어떤.*초안", question):
        return rules["attachment_hint"]
    terms = scenario()["terms"]
    mission = {
        "id": task["id"], "version": scenario()["version"], "company": scenario()["company"],
        "speaker": "김 팀장", "message": task["prompt"], "goal": task["task"],
        "terms": {term: terms[term] for term in task["terms"]},
        "clarifications": {"recipient": "검토 담당: " + PEOPLE[task["workflow"]["reviewer"]]["name"] + "; 최종 전달: " + ", ".join(PEOPLE[p]["name"] for p in task["workflow"]["recipients"])},
    }
    progress = office_workflow.public(state, task, PEOPLE)
    recipient = " · ".join(PEOPLE[p]["name"] for p in task["workflow"]["recipients"])
    guidance = progress_reply(progress, recipient)
    if PROGRESS_QUESTION.fullmatch(re.sub(r"[\s?？!.,]+", "", question)):
        return guidance
    if ai_backend().mode == "demo":
        return guidance
    latest = latest_attempt(state) or {}
    history = [m for m in state.get("messenger", [])
               if m["mission_id"] == task["id"] and m["sender"]["id"] == "manager"][-4:]
    context = {"game_time": office_time.public(state), "deadline": task["deadline"],
               "workflow": {"next_step": guidance, "phase": progress["phase"], "approved_version": progress["approved_version"],
                            "current_version": (progress["current"] or {}).get("version"),
                            "recipient": mission["clarifications"]["recipient"],
                            "can_report": "report_sent" in progress["allowed_actions"]}, "latest_mail": {k: latest.get(k) for k in ("subject", "to", "success", "reported")},
               "recent_dialogue": [{"question": m["text"], "reply": m["reply"][:400]} for m in history]}
    try:
        agent = OfficeAgent(ModelClient.from_env(), mission=mission)
        result = agent.respond(question, "manager", context)
    except AgentError as exc:
        raise GameError(str(exc), 503) from exc
    reply = "\n".join(m["text"] for m in result["messages"] if m["npc"] == "manager").strip()
    if not reply:
        raise GameError("팀장 답변을 받지 못했어요. 다시 시도해 주세요.", 503)
    return reply


def coworker_reply(state, mission, peer, text):
    history = [m for m in state.get("messenger", [])
               if m["mission_id"] == mission["id"] and m["sender"]["id"] == peer][-4:]
    receipt = next((m for m in reversed(state.get("messenger", []))
                    if m["mission_id"] == mission["id"] and m["sender"]["id"] == peer
                    and m["kind"] == "recipient_feedback"), None)
    return call_ai("chat", {
        "name": PEOPLE[peer]["name"], "role": PEOPLE[peer]["description"],
        "instruction": mission["prompt"] if peer == mission["from"] else None,
        "task": mission["task"],
        "receipt": {key: receipt[key] for key in ("status", "reply")} if receipt else None,
        "history": [{"message": m["text"][:400], "reply": m["reply"][:400]} for m in history],
        "message": text,
    })["reply"]


def mail_work_action(mission, recipient):
    rules = mission["workflow"]
    if rules["approval_required"] and recipient == rules["reviewer"] and recipient not in rules["recipients"]:
        return "request_review"
    return "send"


def sent_request(state, payload):
    request_id = payload.get("request_id")
    if not isinstance(request_id, str) or not request_id:
        return None
    return next((item for item in state["mail"] if item.get("request_id") == request_id), None)


def shares_approved_file(state, mission, action, attachment_id):
    if action != "send" or not attachment_id or not mission["workflow"]["approval_required"]:
        return False
    workflow = office_workflow.work(state, mission)
    current = office_workflow.version(workflow)
    return bool(current and current.get("attachment_id") == attachment_id
                and office_workflow.approved(workflow, mission["workflow"]))


def timed_actions(state, mission, payload):
    action = payload.get("action")
    time_rules = office_time.rules()["action_minutes"]
    if action != "send_mail":
        if action in time_rules or action in ("move", "retry_delivery"):
            return [(payload, office_time.cost(state, mission, payload))]
        return []
    if sent_request(state, payload):
        return []
    work_action = mail_work_action(mission, payload.get("recipient"))
    work_payload = {**payload, "action": work_action}
    work_minutes = office_time.cost(state, mission, work_payload)
    if shares_approved_file(state, mission, work_action, payload.get("attachment_id")):
        return [(work_payload, work_minutes)]
    save_payload = {**payload, "action": "save_work"}
    save_minutes = office_time.cost(state, mission, save_payload)
    if save_minutes and work_action == "request_review":
        work_minutes = time_rules["request_review"]
    return [(save_payload, save_minutes), (work_payload, work_minutes)]


def send_mail(state, mission, payload, *, action_times, started_at, evaluate_fn=None):
    """메일로 보낸 결과물을 검토 또는 부서 전달에 연결합니다."""
    recipient = payload.get("recipient")
    if not isinstance(recipient, str) or recipient not in PEOPLE:
        raise GameError("주소록에서 받는 사람을 선택해 주세요.")
    cc = office_workflow.validate_cc(payload, recipient, PEOPLE)
    attachment_id = payload.get("attachment_id")
    request_id = payload.get("request_id")
    if not isinstance(request_id, str) or not 8 <= len(request_id) <= 100:
        raise GameError("발송 요청 ID가 필요합니다.")
    subject = clean_text(payload.get("subject"), 100, "제목")
    body = clean_text(payload.get("body"), 4000, "메일 본문")
    if len(body) < 8:
        raise GameError("메일 본문을 8자 이상 작성해 주세요.")
    existing = sent_request(state, payload)
    if existing:
        file = existing.get("attachment") or {}
        if (existing["mission_id"], existing["to"], existing["subject"], existing["body"], existing.get("cc", []), file.get("id")) != (
            mission["id"], recipient, subject, body, cc, attachment_id
        ):
            raise GameError("이미 사용한 발송 요청 ID입니다.", 409)
        return {"sent_id": existing["id"]}

    workflow = office_workflow.work(state, mission)
    if office_workflow.received(workflow, mission["workflow"]):
        raise GameError("부서의 정상 수신을 확인했어요. 메신저에서 완료 보고를 진행해 주세요.", 409)
    work_action = mail_work_action(mission, recipient)
    at = action_times.get(work_action, started_at)
    args = {"work_version": payload.get("work_version")}
    sharing = shares_approved_file(state, mission, work_action, attachment_id)
    if not sharing:
        office_workflow.handle(state, mission, {
            **args, "action": "save_work", "subject": subject, "body": body, "attachment_id": attachment_id,
        }, PEOPLE, at=started_at)
    current = office_workflow.version(workflow)
    if not sharing:
        args["work_version"] = current["version"]
    result = office_workflow.handle(state, mission, {
        **args, "action": work_action, "recipient": recipient, "cc": cc, "request_id": request_id,
    }, PEOPLE, at=at, error_at=started_at, evaluate_fn=evaluate_fn,
       cover_message={"subject": subject, "body": body} if sharing else None)
    if result.get("operation_error"):
        at = started_at
    elif current["version"] != payload.get("work_version"):
        current["at"] = action_times.get("save_work", started_at)
    if work_action == "send":
        item = next(item for item in state["mail"] if item["id"] == result["sent_id"])
        item["request_id"] = request_id
        return result

    review = office_workflow.latest_review(workflow)
    sent_id = "mail-" + uuid4().hex
    state["mail"].append({
        "id": sent_id, "kind": "sent", "purpose": "review", "folder": "sent",
        "from": "me", "to": recipient, "cc": cc, "subject": subject, "body": body,
        "attachment": office_workflow.work_file(mission, attachment_id),
        "day": state["day"], "mission_id": mission["id"], "read": True, "at": at,
        "work_version": args["work_version"], "request_id": request_id,
        "status": review["status"], "feedback": review["reply"],
    })
    return {**result, "sent_id": sent_id}



def scenes(state):
    """출근 스토리 장면 목록. 화면은 위쪽에 그림(art), 아래쪽에 대화창(speaker·text)으로 보여줍니다.

    - speaker: 대화창 이름표. 빈 문자열이면 내레이션입니다.
    - portrait: 대화창 초상화 ("me" 주인공, "manager" 김 팀장, "ai" AI 선배, None 없음)
    - art: 위쪽 그림 ("building" 회사 외관, "mail" 받은편지함, "office" 사무실)
    - bubbles: 그림 위에 띄울 말풍선, highlight: 업무 지시에서 강조할 회사어
    """
    name = state["character"]["name"] if state["character"] else "신입사원"
    inner = f"{name} (속마음)"
    if state["day"] == 1:
        first_day = scenario()["days"][0]
        starter = next(m for m in first_day["missions"] if m["id"] == first_day["starter_mission"])
        return [
            {"emoji": "🏢", "title": "드디어 문해전자 첫 출근!", "art": "building", "speaker": inner, "portrait": "me",
             "text": "드디어 첫 출근이다. 면접도 통과했겠다, 열심히 하면 잘할 수 있겠지? 아, 떨린다!"},
            {"emoji": "💬", "title": "최 대리의 첫 업무 메시지", "art": "mail", "speaker": "최 대리",
             "highlight": starter["terms"], "text": starter["prompt"]},
            {"emoji": "😵‍💫", "title": "한국어인데 왜 모르겠지?", "art": "office", "speaker": inner, "portrait": "me",
             "text": "검토를 부탁받는 사람과 참고로 읽는 사람이 다르네. 지시에서 둘을 구분해 보자."},
            {"emoji": "🧑‍💼", "title": "김 팀장의 깜짝 소개", "art": "office", "speaker": "김 팀장", "portrait": "manager",
             "text": "처음 듣는 표현이 많죠? 모르면 AI 선배에게 질문하세요."},
            {"emoji": "🤖", "title": "AI 선배 등장", "art": "office", "speaker": "AI 선배", "portrait": "ai",
             "text": "정답을 대신 쓰기보다는 스스로 이해할 수 있도록 도와드릴게요."},
        ]
    day = scenario()["days"][state["day"] - 1]
    return [{"emoji": day["emoji"], "title": f"DAY {state['day']} · {day['title']}", "art": "office",
             "speaker": "", "portrait": None, "text": day["intro"]}]


def ai_backend():
    path = getattr(settings, "OFFICE_MAIL_AI_BACKEND", "experience.services.mail_ai.DemoMailAI")
    return import_string(path)()


def ai_context(state):
    mission = current_mission(state)
    rules = mission["workflow"]
    progress = office_workflow.public(state, mission, PEOPLE)
    return copy.deepcopy({
        "day": state["day"], "mission_index": state["mission_index"], "character": state["character"],
        "mission": mission, "recipient": PEOPLE[mission["workflow"]["recipients"][0]], "terms": scenario()["terms"],
        "coach_workflow": {
            "approval_required": rules["approval_required"], "phase": progress["phase"],
            "reviewer": progress["reviewer"]["name"] if rules["approval_required"] else None,
            "recipients": [PEOPLE[peer]["name"] for peer in rules["recipients"]],
            "cc": [PEOPLE[peer]["name"] for peer in rules.get("required_cc", [])],
            "attachment_required": bool(rules.get("required_attachment")),
        },
        "questions": state["questions"], "history": state["mail"], "learned_terms": state["learned_terms"],
        "daily_tasks": [{"id": m["id"], "task": m["task"], "deadline": m["deadline"]}
                        for m in office_time.tasks(state, scenario())],
    })


def call_ai(method, context):
    # 실패 시 세션을 저장하지 않습니다. 메일만 발송되고 회신이 사라지는 부분 저장을 방지합니다.
    try:
        result = getattr(ai_backend(), method)(context)
        if not isinstance(result, dict) or not isinstance(result.get("reply"), str) or not result["reply"].strip():
            raise ValueError("Invalid reply")
        if len(result["reply"]) > 6000:
            raise ValueError("Reply too long")
        if method == "reply" and type(result.get("understood")) is not bool:
            raise ValueError("Invalid evaluation")
        learned = result.get("learned_terms", [])
        if not isinstance(learned, list) or not all(isinstance(term, str) for term in learned):
            raise ValueError("Invalid terms")
        return result
    except Exception as exc:
        # 입력한 메일이나 API 키를 로그에 남기지 않습니다.
        logger.warning("Mail AI %s failed (%s)", method, type(exc).__name__)
        raise GameError("응답을 받지 못했어요. 작성한 내용은 그대로 두고 다시 시도해 주세요.", 503) from exc


def public_game_times(value):
    """기존 기록의 실제 시각은 화면에 노출하지 않습니다."""
    if isinstance(value, list):
        return [public_game_times(item) for item in value]
    if not isinstance(value, dict):
        return value
    if "at" not in value:
        return {key: public_game_times(item) for key, item in value.items()}
    at = value["at"]
    if isinstance(at, str) and re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", at):
        return value
    # 업무 지시는 매일 출근할 때 일괄 발행됩니다.
    return {**value, "at": office_time.rules()["start"] if value.get("kind") == "task" else None}


def snapshot(state):
    content = scenario()
    day = content["days"][state["day"] - 1]
    mission = current_mission(state)
    day_progress = [sum(office_workflow.complete(office_workflow.work(state, m), m["workflow"])
                        or (state["day_summaries"].get(str(i + 1), {}).get("legacy_completed", False)) for m in d["missions"])
                    for i, d in enumerate(content["days"])]
    backend = ai_backend()
    history = [
        {**m, "reply": m["reply"].removesuffix(" 이 업무의 지연 스트레스 +1을 한 번 반영했습니다.")}
        if m.get("kind") == "deadline" else m
        for m in state.get("messenger", [])
    ]
    messages = [m for m in history if m["mission_id"] == mission["id"]]
    log = []
    for entry in state["log"]:
        # 이전 휴식 기록에서는 장소 이용 내용만 보여줍니다.
        prefix, separator, rest = entry.partition(" · 휴식 · 스트레스 ")
        if separator:
            _, _, details = rest.partition(" · ")
            entry = f"{prefix} · 휴식 · {details.removesuffix(' (스트레스 0 유지)')}"
        log.append(entry)
    result = {
        "scenario": {"name": content["company"], "version": content["version"], "days_total": len(content["days"])},
        "state": {
            **{key: state[key] for key in ("revision", "character", "day", "mission_index", "day_finished", "complete",
                                          "ending_seen", "coins", "purchased", "rewarded_days", "learned_terms")},
            "log": log,
            "day_title": day["title"], "day_description": day["tone"], "day_difficulty": day["difficulty"],
            "intro_pending": bool(state["character"] and state["day"] not in state["seen_days"]),
            "missions_in_day": len(day["missions"]), "day_progress": day_progress,
            "days": [{"title": d["title"], "difficulty": d["difficulty"], "mission_count": len(d["missions"])}
                     for d in content["days"]],
            "tier": 3 if state["day"] >= 7 else 2 if state["day"] >= 4 else 1,
            "questions_count": len(state["questions"]),
            "unread_count": sum(not item["read"] for item in state["mail"] if item["folder"] == "inbox"),
            "messenger_unread_count": sum(item["kind"] == "task" and item["day"] == state["day"] and not item["read"]
                                          for item in state["mail"]) + sum(m.get("read") is False for m in messages),
            **office_space.public_state(state),
            "placements": placements(state),
        },
        # HTML과 동일하게 수신인 안내를 제공합니다. must/model/실패 문구는 공개하지 않습니다.
        "mission": {**{key: mission[key] for key in ("id", "task", "terms", "from")},
                    "to": mission["workflow"]["recipients"][0], "reviewer": mission["workflow"]["reviewer"],
                    "deadline": mission["deadline"], "needs_cc": bool(mission["workflow"].get("required_cc")),
                    "needs_attachment": bool(mission["workflow"].get("required_attachment"))},
        "clock": office_time.public(state),
        "daily_tasks": [{"id": m["id"], "task": m["task"], "deadline": m["deadline"],
                         "selected": m["id"] == mission["id"], "completed": office_time.done(state, m),
                         "approval_required": m["workflow"]["approval_required"],
                         "cc_count": len(m["workflow"].get("required_cc", [])),
                         "attachment_required": bool(m["workflow"].get("required_attachment")),
                         "timing": copy.deepcopy(office_time.timing(state, m))}
                        for m in day["missions"]] if state["day"] in state["seen_days"] else [],
        "workflow": office_workflow.public(state, mission, PEOPLE),
        "workflow_history": [{"mission_id": m["id"], "day": i + 1, "task": m["task"],
                              **copy.deepcopy(state.get("workflows", {}).get(m["id"], {}))}
                             for i, d in enumerate(content["days"]) for m in d["missions"]
                             if state.get("workflows", {}).get(m["id"], {}).get("versions")],
        "workflow_ai": {"mode": office_workflow.backend().mode, "label": office_workflow.backend().label},
        "messenger": messages,
        "work_files": [file for file in mission.get("files", [])
                       if state["day"] > 1 or file["id"] == mission["workflow"].get("required_attachment")],
        "messenger_history": [m for m in history if m["mission_id"] != mission["id"]],
        "mail": state["mail"], "questions": state["questions"], "contacts": list(CONTACTS),
        "shop": [{**item, "slots": [dict(slot) for slot in DECOR_SLOTS.get(item["id"], ())],
                  "rotatable": item["id"] in DECOR_ROTATABLE} for item in SHOP_ITEMS],
        "scenes": scenes(state), "last_attempt": latest_attempt(state),
        "ai": {"mode": backend.mode, "label": backend.label},
        "office_map": office_space.office_map(),
    }
    for key in ("mail", "messenger", "messenger_history", "questions", "workflow", "workflow_history", "last_attempt"):
        result[key] = public_game_times(result[key])
    return result


def require_active(state):
    if state["complete"] or state["day_finished"]:
        raise GameError("오늘의 학습을 마쳤어요. 다음 날 출근하거나 성장 기록을 확인해 주세요.", 409)
    if state["day"] not in state["seen_days"]:
        raise GameError("먼저 출근 이야기를 확인해 주세요.", 409)


def apply_action(request, data):
    if not isinstance(data, dict):
        raise GameError("올바른 JSON 객체가 필요합니다.")
    stored_revision = request.session.get(SESSION_KEY, {}).get("revision")
    state = copy.deepcopy(load_state(request))
    if type(data.get("revision")) is not int or data["revision"] != state["revision"]:
        raise GameError("다른 화면에서 기록이 바뀌었어요. 상태를 새로 확인한 뒤 다시 시도해 주세요.", 409)
    mission = current_mission(state)
    before = copy.deepcopy(state)
    timings = timed_actions(state, mission, data)
    duration = sum(amount for _, amount in timings)
    if duration and state["game_minutes"] + duration > office_time.minutes(office_time.rules()["end"]):
        # 남은 시간이 부족해도 입력·거리·버전은 같은 규칙으로 검사합니다. AI 호출과 실제 변경은 하지 않습니다.
        perform_action(copy.deepcopy(state), data, preview=True)
        record = office_time.interrupted(state, mission, data, duration)
        office_time.checkout(state, scenario())
        extra = {"action_incomplete": record, "operation_error": "시간이 부족해 행동을 완료하지 못하고 18:00 퇴근 정산을 마쳤어요."}
    else:
        elapsed = state["game_minutes"]
        action_times = {}
        for payload, amount in timings:
            elapsed += amount
            action_times[payload["action"]] = office_time.display(elapsed)
        extra = perform_action(state, data, action_times=action_times)
        if not extra.get("operation_error"):
            for payload, amount in timings:
                office_time.advance(state, before, mission, payload, amount)
                before["game_minutes"] = state["game_minutes"]
        if not state["day_finished"] and state["day"] in state["seen_days"]:
            all_done = all(office_time.done(state, m) for m in office_time.tasks(state, scenario()))
            if state["game_minutes"] >= office_time.minutes(office_time.rules()["end"]) or (all_done and office_time.rules()["finish_early_when_all_done"]):
                office_time.checkout(state, scenario(), early=all_done and state["game_minutes"] < office_time.minutes(office_time.rules()["end"]))
    state["revision"] += 1
    result = {**snapshot(state), **extra}
    save_state(request, state, expected_revision=stored_revision, compare=True)
    return result


def perform_action(state, data, *, preview=False, action_times=None):
    action = data.get("action")
    action_times = action_times or {}
    started_at = office_time.display(state["game_minutes"])
    at = action_times.get(action, started_at)
    extra = {}
    if action == "reset":
        previous_revision = state["revision"]
        state.clear()
        state.update(initial_state())
        state["revision"] = previous_revision
    elif action in ("choose_character", "start_new_game"):
        if action == "choose_character" and state["character"]:
            raise GameError("이미 주인공을 선택했어요. 새 게임에서 다시 선택할 수 있습니다.", 409)
        gender = data.get("gender")
        if not isinstance(gender, str) or gender not in CHARACTERS:
            raise GameError("영자 또는 영철을 선택해 주세요.")
        if action == "start_new_game":
            previous_revision = state["revision"]
            state.clear()
            state.update(initial_state(), revision=previous_revision)
        state["character"] = dict(CHARACTERS[gender])
        add_log(state, f"{state['character']['name']}이(가) 문해전자에 입사했습니다.")
    else:
        if not state["character"]:
            raise GameError("먼저 주인공을 선택해 주세요.", 409)
        mission = current_mission(state)
        if action in ("send_mail", "save_work", "request_review", "send", "retry_delivery", "next", "undo", "report_sent", "select_task", "end_day", "chat") and data.get("mission_id") != mission["id"]:
            raise GameError("현재 업무가 바뀌었어요. 메신저에서 새 업무 지시를 확인해 주세요.", 409)
        if action == "move":
            require_active(state)
            office_space.move(state, data.get("path"))
        elif action == "finish_intro":
            if state["day"] not in state["seen_days"]:
                state["seen_days"].append(state["day"])
                add_log(state, "출근 이야기를 확인했습니다.")
            add_daily_tasks(state)
        elif action == "read":
            item = next((item for item in state["mail"] if item["id"] == data.get("mail_id")), None)
            if item is None or item["folder"] not in ("inbox", "messenger"):
                raise GameError("읽을 업무 메시지나 메일을 선택해 주세요.")
            item["read"] = True
        elif action == "read_receipts":
            peer = data.get("peer")
            if data.get("mission_id") != mission["id"]:
                raise GameError("현재 업무의 메신저를 다시 열어 주세요.", 409)
            if peer is not None and (not isinstance(peer, str) or peer not in PEOPLE):
                raise GameError("메신저에서 대화 상대를 선택해 주세요.")
            for message in state.get("messenger", []):
                if message["mission_id"] == mission["id"] and message.get("read") is False:
                    if peer is None or message["sender"]["id"] == peer:
                        message["read"] = True
        elif action in ("send_mail", "save_work", "request_review", "send", "retry_delivery", "report_sent"):
            if action == "send_mail" and sent_request(state, data):
                return send_mail(state, mission, data, action_times=action_times, started_at=started_at)
            require_active(state)
            evaluate_fn = None
            if preview:
                def evaluate_fn(method, context):
                    return {"status": "uncertain" if method == "review" else "needs_information", "reply": "검증"}
            if action == "send_mail":
                extra.update(send_mail(state, mission, data, action_times=action_times,
                                       started_at=started_at, evaluate_fn=evaluate_fn))
            else:
                extra.update(office_workflow.handle(state, mission, data, PEOPLE, at=at,
                                                    error_at=started_at, evaluate_fn=evaluate_fn))
            add_log(state, {"send_mail": "업무 메일 발송", "save_work": "결과물 저장", "request_review": "팀장 검토",
                            "send": "부서 전달 시도", "retry_delivery": "부서 회신 재시도",
                            "report_sent": "노티 완료 보고"}[action])
        elif action == "chat":
            require_active(state)
            peer = data.get("peer")
            if not isinstance(peer, str) or peer not in PEOPLE:
                raise GameError("메신저에서 대화 상대를 선택해 주세요.")
            text = clean_text(data.get("text"), 220, "메시지")
            if not preview:
                reply = manager_reply(state, text) if peer == "manager" else coworker_reply(state, mission, peer, text)
                office_workflow.message(state, mission, PEOPLE[peer], text, reply, "chat", at=at)
        elif action == "ask":
            if state["complete"]:
                raise GameError("AI 선배가 마지막 인사를 남겼어요. 이전 상담 기록은 계속 볼 수 있습니다.", 409)
            if state["day"] not in state["seen_days"]:
                raise GameError("먼저 출근 이야기를 확인해 주세요.", 409)
            if state["day_finished"]:
                raise GameError("퇴근 정산을 마쳤어요. 다음 날 출근해 주세요.", 409)
            question = clean_text(data.get("question"), 220, "질문")
            context = ai_context(state)
            context["question"] = question
            response = {"reply": "", "learned_terms": []} if preview else call_ai("coach", context)
            state["questions"].append({"day": state["day"], "mission_id": mission["id"],
                                       "question": question, "reply": response["reply"], "at": at})
            for term in response.get("learned_terms", []):
                if term in scenario()["terms"] and term not in state["learned_terms"]:
                    state["learned_terms"].append(term)
            add_log(state, "AI 선배에게 회사어를 질문했습니다.")
        elif action == "undo":
            require_active(state)
            if not latest_attempt(state) and not office_workflow.version(office_workflow.work(state, mission)):
                raise GameError("다시 작성할 메일이 없습니다.", 409)
            add_log(state, "UNDO · 이전 메일과 회신을 보존하고 다시 작성합니다.")
        elif action == "next":
            require_active(state)
            if not office_workflow.complete(office_workflow.work(state, mission), mission["workflow"]):
                raise GameError("현재 승인 버전의 부서 정상 수신과 노티 완료 보고가 필요합니다.", 409)
            remaining = [(i, m) for i, m in enumerate(office_time.tasks(state, scenario())) if not office_time.done(state, m)]
            if remaining:
                state["mission_index"] = remaining[0][0]
            else:
                office_time.checkout(state, scenario(), early=True)
        elif action == "select_task":
            if state["day"] not in state["seen_days"]:
                raise GameError("먼저 출근 이야기를 확인해 주세요.", 409)
            selected = next((i for i, m in enumerate(office_time.tasks(state, scenario())) if m["id"] == data.get("target_mission_id")), None)
            if selected is None:
                raise GameError("오늘 배정된 업무를 선택해 주세요.", 409)
            state["mission_index"] = selected
        elif action == "end_day":
            require_active(state)
            state["game_minutes"] = office_time.minutes(office_time.rules()["end"])
            office_time.checkout(state, scenario())
        elif action == "next_day":
            if not state["day_finished"] or state["complete"] or state["day"] >= len(scenario()["days"]):
                raise GameError("현재는 다음 날로 출근할 수 없습니다.", 409)
            state["day"] += 1
            state["mission_index"] = 0
            state["day_finished"] = False
            state["game_minutes"] = office_time.minutes(office_time.rules()["start"])
            state["walk_remainder"] = 0
            add_log(state, "새로운 출근날이 시작되었습니다.")
        elif action == "graduate":
            if state["day"] != len(scenario()["days"]) or not state["day_finished"]:
                raise GameError("DAY 7의 퇴근 정산을 마친 뒤 졸업식에 참여해 주세요.", 409)
            if not state["complete"]:
                state["complete"] = True
                state["ending_seen"] = True
                add_log(state, "AI 선배와 작별하고 7일 회사어 적응 과정을 수료했습니다.")
        elif action == "buy":
            item_id = data.get("item_id")
            item = next((item for item in SHOP_ITEMS if item["id"] == item_id), None)
            if not item:
                raise GameError("상점에 없는 상품입니다.")
            if item_id in state["purchased"] or state["coins"] < item["price"]:
                raise GameError("이미 구매한 소품이거나 포인트가 부족합니다.", 409)
            state["coins"] -= item["price"]
            state["purchased"].append(item_id)
            add_log(state, f"{item['name']} 구매 · {item['price']}G")
        elif action == "place":
            # 산 소품을 정해진 자리 중 하나로 옮깁니다. 게임 시간은 쓰지 않고, 하루를 마친 뒤에도 꾸밀 수 있습니다.
            item_id, slot_id = data.get("item_id"), data.get("slot_id")
            item = next((item for item in SHOP_ITEMS if item["id"] == item_id), None)
            if not item or item_id not in state["purchased"]:
                raise GameError("구매한 소품만 놓을 수 있어요.", 409)
            slot = next((s for s in DECOR_SLOTS.get(item_id, ()) if s["id"] == slot_id), None)
            if not slot:
                raise GameError("이 소품을 놓을 수 없는 자리예요.")
            facing = data.get("facing")
            placed = state.setdefault("placements", {})
            if item_id in DECOR_ROTATABLE:
                # 방향을 보내지 않으면 지금 방향을 유지합니다.
                facing = placements(state)[item_id]["facing"] if facing is None else facing
                if facing not in FACINGS:
                    raise GameError("소품 방향은 정면·오른쪽·뒤쪽·왼쪽 중 하나여야 해요.")
                new = {"slot": slot_id, "facing": facing}
                where = f"{slot['label']}에 {FACING_LABELS[facing]}을 보게"
            elif facing is not None:
                raise GameError("이 소품은 방향을 바꿀 수 없어요.")
            else:
                new, where = slot_id, f"{slot['label']}에"
            if placed.get(item_id) != new:
                placed[item_id] = new
                add_log(state, f"{item['name']}을(를) {where} 두었습니다.")
        elif action == "preview_day":
            # 참고 HTML의 빠른 체험 기능. 기록·구매·이미 받은 일급은 보존합니다.
            target = data.get("day")
            if type(target) is not int or not 1 <= target <= len(scenario()["days"]):
                raise GameError("DAY 1~7 중에서 선택해 주세요.")
            state.update(day=target, mission_index=0, day_finished=False, complete=False, ending_seen=False,
                         game_minutes=office_time.minutes(office_time.rules()["start"]), walk_remainder=0)
            if target in state["seen_days"]:
                state["seen_days"].remove(target)
            add_log(state, "시연용 DAY 이동 · 이전 기록은 보존됩니다.")
        else:
            raise GameError("알 수 없는 메일 게임 행동입니다.")
    return extra
