"""문해메일의 서버 규칙. 기존 office_game.py와 기존 게임 세션은 변경하지 않습니다.

URL → views/office_mail.py → 이 서비스 → Django 익명 세션 순서로 동작합니다.
브라우저는 입력만 보내고, 판정·DAY·일급·메일함은 서버에서 결정합니다.
"""

import copy
import json
import logging
from functools import lru_cache

from django.conf import settings
from django.utils import timezone
from django.utils.module_loading import import_string

from experience.services.office_game import GameError, SHOP_ITEMS, clean_text
from experience.ai.agent import OfficeAgent
from experience.ai.client import AgentError, ModelClient
from experience.services import office_space, office_workflow, office_time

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


@lru_cache(maxsize=1)
def scenario():
    return json.loads((settings.SCENARIOS_DIR / "office_mail_v1.json").read_text(encoding="utf-8"))


def initial_state():
    return {
        "version": 1, "revision": 0, "character": None, "day": 1, "mission_index": 0,
        "seen_days": [], "day_finished": False, "complete": False, "ending_seen": False,
        "mail": [], "questions": [], "learned_terms": [], "log": [],
        "coins": 0, "rewarded_days": [], "purchased": [], "workflows": {},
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
    if missing or map_changed:
        state.update(missing)
        if map_changed:
            # 이전 복도 좌표에 갇히지 않도록 위치만 옮기고 학습·스트레스 기록은 보존합니다.
            state["position"] = dict(office_space.office_map()["spawn"])
            state["map_version"] = office_space.office_map()["version"]
        state["revision"] += 1
        save_state(request, state)
    if state["character"] and state["day"] in state["seen_days"]:
        for task in office_time.tasks(state, scenario()):
            add_task(state, task)
    return state


def current_mission(state):
    return scenario()["days"][state["day"] - 1]["missions"][state["mission_index"]]


def add_log(state, text):
    state["log"].append(f"DAY {state['day']} · {text}")
    state["log"] = state["log"][-100:]


def now():
    return timezone.localtime().strftime("%Y-%m-%d %H:%M")


def add_task(state, mission=None):
    mission = mission or current_mission(state)
    mail_id = "task-" + mission["id"]
    if any(item["id"] == mail_id for item in state["mail"]):
        return
    milestone = "팀장 검토 요청" if mission["deadline"]["milestone"] == "request_review" else "부서 최종 전달"
    state["mail"].append({
        "id": mail_id, "kind": "task", "folder": "messenger", "from": "manager", "to": "me",
        "subject": f"[DAY {state['day']}] {mission['task']}",
        "body": mission["prompt"].replace("영자/영철", state["character"]["name"]) + "\n\n검토 담당: " + PEOPLE[mission["workflow"]["reviewer"]]["name"] + "\n최종 전달 대상: " + " · ".join(PEOPLE[p]["name"] for p in mission["workflow"]["recipients"]),
        "day": state["day"], "mission_id": mission["id"], "read": False, "at": now(),
        "deadline": mission["deadline"],
    })
    state["mail"][-1]["body"] += f"\n마감: {mission['deadline']['time']}까지 {milestone}"


def attempts(state, mission_id=None):
    return [item for item in state["mail"] if item["kind"] == "sent"
            and (mission_id is None or item["mission_id"] == mission_id)]


def latest_attempt(state):
    records = attempts(state, current_mission(state)["id"])
    return records[-1] if records else None


def manager_reply(state, question):
    task = current_mission(state)
    terms = scenario()["terms"]
    mission = {
        "id": task["id"], "version": scenario()["version"], "company": scenario()["company"],
        "speaker": "김 팀장", "message": task["prompt"], "goal": task["task"],
        "terms": {term: terms[term] for term in task["terms"]},
        "clarifications": {"recipient": "검토 담당: " + PEOPLE[task["workflow"]["reviewer"]]["name"] + "; 최종 전달: " + ", ".join(PEOPLE[p]["name"] for p in task["workflow"]["recipients"]),
                           "deadline": task["deadline"]["time"] + "까지 " + task["deadline"]["milestone"]},
    }
    latest = latest_attempt(state) or {}
    history = [m for m in state.get("messenger", []) if m["mission_id"] == task["id"]][-4:]
    context = {"game_time": office_time.public(state), "deadline": task["deadline"], "workflow": office_workflow.public(state, task, PEOPLE), "latest_mail": {k: latest.get(k) for k in ("subject", "to", "success", "reported")},
               "recent_dialogue": [{"question": m["text"], "reply": m["reply"][:400]} for m in history]}
    try:
        agent = OfficeAgent(ModelClient.from_env(), mission=mission)
        result = agent.respond(question, "manager", context)
    except AgentError as exc:
        raise GameError(str(exc), 503) from exc
    return "\n".join(m["text"] for m in result["messages"] if m["npc"] == "manager")


def scenes(state):
    """출근 스토리 장면 목록. 화면은 위쪽에 그림(art), 아래쪽에 대화창(speaker·text)으로 보여줍니다.

    - speaker: 대화창 이름표. 빈 문자열이면 내레이션입니다.
    - portrait: 대화창 초상화 ("me" 주인공, "manager" 김 팀장, "ai" AI 선배, None 없음)
    - art: 위쪽 그림 ("building" 회사 외관, "messenger" 메신저 창, "office" 사무실)
    - bubbles: 그림 위에 띄울 말풍선, highlight: 메신저에서 강조할 회사어
    """
    name = state["character"]["name"] if state["character"] else "신입사원"
    inner = f"{name} (속마음)"
    if state["day"] == 1:
        terms = ["EOD", "디벨롭", "컨펌", "노티"]
        return [
            {"emoji": "🏢", "title": "드디어 문해전자 첫 출근!", "art": "building", "speaker": inner, "portrait": "me",
             "text": "드디어 첫 출근이다. 면접도 통과했겠다, 열심히 하면 잘할 수 있겠지? 아, 떨린다!"},
            {"emoji": "📨", "title": "김 팀장님의 첫 메시지", "art": "messenger", "speaker": "김 팀장", "portrait": "manager",
             "highlight": terms, "text": "금일 EOD까지 기획안 디벨롭해서 컨펌받고 유관부서에 노티해주세요."},
            {"emoji": "😵‍💫", "title": "한국어인데 왜 모르겠지?", "art": "office", "speaker": inner, "portrait": "me",
             "bubbles": [f"{term}?" for term in terms], "text": "……? EOD? 디벨롭? 컨펌? 노티? 이게 다 무슨 소리야?"},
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
    return copy.deepcopy({
        "day": state["day"], "mission_index": state["mission_index"], "character": state["character"],
        "mission": mission, "recipient": PEOPLE[mission["workflow"]["recipients"][0]], "terms": scenario()["terms"],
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


def snapshot(state):
    content = scenario()
    day = content["days"][state["day"] - 1]
    mission = current_mission(state)
    day_progress = [sum(office_workflow.complete(office_workflow.work(state, m), m["workflow"])
                        or (state["day_summaries"].get(str(i + 1), {}).get("legacy_completed", False)) for m in d["missions"])
                    for i, d in enumerate(content["days"])]
    definitions = {term: content["terms"][term] for term in dict.fromkeys(
        [term for d in content["days"][:state["day"]] for m in d["missions"] for term in m["terms"]]
        + state["learned_terms"]) if term in content["terms"]}
    backend = ai_backend()
    return {
        "scenario": {"name": content["company"], "version": content["version"], "days_total": len(content["days"])},
        "state": {
            **{key: state[key] for key in ("revision", "character", "day", "mission_index", "day_finished", "complete",
                                          "ending_seen", "coins", "purchased", "rewarded_days", "learned_terms", "log")},
            "day_title": day["title"], "day_description": day["tone"],
            "intro_pending": bool(state["character"] and state["day"] not in state["seen_days"]),
            "missions_in_day": len(day["missions"]), "day_progress": day_progress,
            "days": [{"title": d["title"], "mission_count": len(d["missions"])} for d in content["days"]],
            "tier": 3 if state["day"] >= 7 else 2 if state["day"] >= 4 else 1,
            "questions_count": len(state["questions"]),
            "unread_count": sum(not item["read"] for item in state["mail"] if item["folder"] == "inbox"),
            "definitions": definitions,
            **office_space.public_state(state, mission["id"]),
        },
        # HTML과 동일하게 수신인 안내를 제공합니다. must/model/실패 문구는 공개하지 않습니다.
        "mission": {**{key: mission[key] for key in ("id", "task", "terms")}, "from": "manager",
                    "to": mission["workflow"]["recipients"][0], "reviewer": mission["workflow"]["reviewer"], "deadline": mission["deadline"]},
        "clock": office_time.public(state),
        "daily_tasks": [{"id": m["id"], "task": m["task"], "deadline": m["deadline"],
                         "selected": m["id"] == mission["id"], "completed": office_time.done(state, m),
                         "timing": copy.deepcopy(office_time.timing(state, m))}
                        for m in day["missions"]] if state["day"] in state["seen_days"] else [],
        "workflow": office_workflow.public(state, mission, PEOPLE),
        "workflow_history": [{"mission_id": m["id"], "day": i + 1, "task": m["task"],
                              **copy.deepcopy(state.get("workflows", {}).get(m["id"], {}))}
                             for i, d in enumerate(content["days"]) for m in d["missions"]
                             if state.get("workflows", {}).get(m["id"], {}).get("versions")],
        "workflow_ai": {"mode": office_workflow.backend().mode, "label": office_workflow.backend().label},
        "messenger": [m for m in state.get("messenger", []) if m["mission_id"] == mission["id"]],
        "mail": state["mail"], "questions": state["questions"], "contacts": list(CONTACTS),
        "shop": list(SHOP_ITEMS), "scenes": scenes(state), "last_attempt": latest_attempt(state),
        "ai": {"mode": backend.mode, "label": backend.label},
        "office_map": office_space.office_map(),
    }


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
    duration = office_time.cost(state, mission, data)
    if duration and state["game_minutes"] + duration > office_time.minutes(office_time.rules()["end"]):
        # 남은 시간이 부족해도 입력·거리·버전은 같은 규칙으로 검사합니다. AI 호출과 실제 변경은 하지 않습니다.
        perform_action(copy.deepcopy(state), data, preview=True)
        record = office_time.interrupted(state, mission, data, duration)
        office_time.checkout(state, scenario())
        extra = {"action_incomplete": record, "operation_error": "시간이 부족해 행동을 완료하지 못하고 18:00 퇴근 정산을 마쳤어요."}
    else:
        extra = perform_action(state, data)
        if data.get("action") in office_time.rules()["action_minutes"] or data.get("action") in ("move", "retry_delivery"):
            if not extra.get("operation_error"):
                office_time.advance(state, before, mission, data, duration)
        if not state["day_finished"] and state["day"] in state["seen_days"]:
            all_done = all(office_time.done(state, m) for m in office_time.tasks(state, scenario()))
            if state["game_minutes"] >= office_time.minutes(office_time.rules()["end"]) or (all_done and office_time.rules()["finish_early_when_all_done"]):
                office_time.checkout(state, scenario(), early=all_done and state["game_minutes"] < office_time.minutes(office_time.rules()["end"]))
    state["revision"] += 1
    result = {**snapshot(state), **extra}
    save_state(request, state, expected_revision=stored_revision, compare=True)
    return result


def perform_action(state, data, preview=False):
    action = data.get("action")
    extra = {}
    if action == "reset":
        previous_revision = state["revision"]
        state.clear()
        state.update(initial_state())
        state["revision"] = previous_revision
    elif action == "choose_character":
        if state["character"]:
            raise GameError("이미 주인공을 선택했어요. 새 게임에서 다시 선택할 수 있습니다.", 409)
        gender = data.get("gender")
        if not isinstance(gender, str) or gender not in CHARACTERS:
            raise GameError("영자 또는 영철을 선택해 주세요.")
        state["character"] = dict(CHARACTERS[gender])
        add_log(state, f"{state['character']['name']}이(가) 문해전자에 입사했습니다.")
    else:
        if not state["character"]:
            raise GameError("먼저 주인공을 선택해 주세요.", 409)
        mission = current_mission(state)
        if action in ("save_work", "request_review", "send", "retry_delivery", "next", "undo", "chat", "report_sent", "visit", "rest", "select_task", "end_day") and data.get("mission_id") != mission["id"]:
            raise GameError("현재 업무가 바뀌었어요. 새 업무 메일을 확인해 주세요.", 409)
        if action in ("move", "visit", "rest"):
            require_active(state)
            if action == "move":
                office_space.move(state, data.get("path"))
            elif action == "visit":
                office_space.visit(state, data.get("place"), mission["id"])
            else:
                extra["rest_result"] = office_space.rest(state, data.get("place"), mission["id"])
                add_log(state, f"휴식 · 스트레스 {extra['rest_result']['delta']:+d} · {extra['rest_result']['message']}")
        elif action == "finish_intro":
            if state["day"] not in state["seen_days"]:
                state["seen_days"].append(state["day"])
                add_log(state, "출근 이야기를 확인했습니다.")
            for assigned in office_time.tasks(state, scenario()):
                add_task(state, assigned)
        elif action == "read":
            item = next((item for item in state["mail"] if item["id"] == data.get("mail_id")), None)
            if item is None or item["folder"] not in ("inbox", "messenger"):
                raise GameError("받은편지함에서 메일을 선택해 주세요.")
            item["read"] = True
        elif action in ("save_work", "request_review", "send", "retry_delivery", "report_sent"):
            require_active(state)
            if not any(m["kind"] == "task" and m["mission_id"] == mission["id"] and m["read"] for m in state["mail"]):
                raise GameError("먼저 팀장 메신저에서 현재 업무를 확인해 주세요.", 409)
            extra.update(office_workflow.handle(state, mission, data, PEOPLE,
                evaluate_fn=(lambda method, context: {"status": "uncertain" if method == "review" else "needs_information", "reply": "검증"}) if preview else None))
            add_log(state, {"save_work": "결과물 저장", "request_review": "팀장 검토", "send": "부서 전달 시도",
                            "retry_delivery": "부서 회신 재시도", "report_sent": "노티 완료 보고"}[action])
        elif action == "chat":
            require_active(state)
            text = clean_text(data.get("text"), 220, "메시지")
            reply = "" if preview else manager_reply(state, text)
            office_workflow.message(state, mission, PEOPLE[mission["workflow"]["reviewer"]], text, reply, "chat")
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
                                       "question": question, "reply": response["reply"], "at": now()})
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
