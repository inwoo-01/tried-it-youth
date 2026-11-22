"""해봤음청년 7일 회사어 적응 게임의 **서버 게임 규칙**.

이 파일을 수정할 때 기억할 네 가지 Django 학습 포인트
==================================================
1) View(`experience/views/office_rpg.py`)는 HTTP 요청을 받습니다.
2) Service(이 파일)는 '미션을 끝냈나?', '다음 날로 갈 수 있나?'를 판정합니다.
3) 시나리오 JSON은 용어·대사·후속 상황의 근거 데이터입니다. AI가 즉석에서
   회사 규칙을 지어내지 못하도록, 시나리오로 검수된 결과만 이용합니다.
4) request.session은 로그인 없는 **현재 브라우저**의 학습 기록을 보관합니다.
   세션 만료/쿠키 삭제/서버 세션 저장소 삭제 시 복구는 보장되지 않습니다.

현재 NPC는 AI Agent가 아닌 '문자열 규칙 기반' 시연입니다.
실제 AI 대화를 붙일 때는 아래 `_npc_reply`만 교체해도 View/API 구조는 유지됩니다.
"""

import json
import re
from functools import lru_cache

from django.conf import settings

# 새로운 7일 게임은 v2 키를 사용합니다.
# 기존 v1 세션을 삭제하지 않고 한 번만 업그레이드하는 기능이 아래에 있습니다.
SESSION_KEY = "office_language_game_v2"
LEGACY_SESSION_KEY = "office_language_game_v1"
MAX_QUESTION_LENGTH = 180
MAX_INTERPRET_LENGTH = 700
MAX_REASON_LENGTH = 600

# 미션을 모두 완료하면 하루에 '가상 일급' 100G를 **한 번만** 받습니다.
# 실제 임금·현금 가치가 있는 화폐가 아니라 화면 꾸미기용 게임 포인트입니다.
# 상점 목록을 서버에서 정의해야 사용자가 가격을 변조할 수 없습니다.
SHOP_ITEMS = (
    {"id": "plant", "name": "싱그러운 화분", "price": 60, "description": "사무실 곳곳에 초록 식물을 놓아요."},
    {"id": "art", "name": "응원 포스터", "price": 90, "description": "벽에 회사어 응원 포스터를 걸어요."},
    {"id": "rug", "name": "컬러 카펫", "price": 110, "description": "바닥에 산뜻한 컬러 카펫을 깔아요."},
    {"id": "desk-clock", "name": "디지털 탁상시계", "price": 120, "description": "책상 위에 작은 디지털 시계를 놓아요."},
    {"id": "lamp", "name": "무드 조명", "price": 140, "description": "은은한 무드 조명을 세워 둬요."},
    {"id": "sofa", "name": "쿠션 소파", "price": 160, "description": "포근한 쿠션 소파를 새로 들여놔요."},
)


@lru_cache(maxsize=1)
def load_scenario():
    """검수된 시나리오 JSON을 읽습니다.

    파일명은 기존 프로젝트와의 호환을 위해 그대로 둡니다. 내용은 DAY 1~7입니다.
    lru_cache는 매 요청마다 JSON 파일을 읽지 않도록 메모리에 보관합니다.
    개발 중 파일을 수정하면 Django 서버를 다시 시작해 주세요.
    """
    path = settings.SCENARIOS_DIR / "office_language_v1.json"
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def missions():
    """7일 × 3개 미션을 21개의 목록으로 펼칩니다.

    예: 0~2번째 미션 = DAY 1, 3~5번째 미션 = DAY 2.
    **날짜 수나 미션 수를 직접 코드에 7/21로 고정하지 않는 것**이 확장에 유리합니다.
    """
    return [m for day in load_scenario()["days"] for m in day["missions"]]


def mission_day_index(index):
    """현재 전체 미션 번호가 몇 번째 출근날(DAY)에 속하는지 계산합니다."""
    start = 0
    for day_index, day in enumerate(load_scenario()["days"]):
        end = start + len(day["missions"])
        if start <= index < end:
            return day_index
        start = end
    return len(load_scenario()["days"]) - 1


def day_start(day_index):
    """DAY 번호(0부터 시작)를 그날의 첫 미션 번호로 변환합니다."""
    return sum(len(day["missions"]) for day in load_scenario()["days"][:day_index])


def initial_state():
    """세션에 저장할 첫 상태를 생성합니다. Django DB 모델이나 로그인은 필요 없습니다."""
    total = len(missions())
    return {
        "version": 2,
        "index": 0,                   # 전체 미션 중 현재 위치 (0~20)
        "briefed": [False] * total,   # 각 미션의 메시지를 받았는지
        "attempts": [[] for _ in range(total)],  # UNDO 이전 답안도 모두 남김
        "redo_pending": False,       # UNDO를 누른 경우에만 재제출 허용
        "questions": [],             # NPC에게 물어본 내용 (현재 세션)
        "learned_terms": [],         # 설명을 요청한 단어
        "log": ["DAY 1 · 문해전자에 첫 출근했습니다."],
        "awaiting_next_day": False,  # 해당 날짜의 미션 3개를 모두 완료해 DAY 전환 대기
        "rewarded_days": [],         # 보상을 받은 DAY 번호: 중복 일급 방지
        "coins": 0,                  # 상점에서 사용하는 가상 게임 포인트
        "purchased": [],             # 구매한 실내 소품 ID
        "complete": False,          # DAY 7까지 마쳤는지
    }


def migrate_legacy_state(old):
    """이전 버전(DAY 1의 3개 미션) 사용자 기록을 가능한 범위에서 복원합니다.

    이전 파일을 사용하다 새 ZIP으로 교체한 사용자가 DAY 1을 다시 해야 하는
    불편을 줄이기 위한 코드입니다. 기존 세션 자체는 삭제하거나 수정하지 않습니다.
    """
    new = initial_state()
    count = min(3, len(missions()))
    for i in range(count):
        if i < len(old.get("attempts", [])):
            new["attempts"][i] = old["attempts"][i]
        if i < len(old.get("briefed", [])):
            new["briefed"][i] = bool(old["briefed"][i])
    new["questions"] = old.get("questions", []) if isinstance(old.get("questions"), list) else []
    new["learned_terms"] = old.get("learned_terms", []) if isinstance(old.get("learned_terms"), list) else []
    if isinstance(old.get("log"), list):
        new["log"] = old["log"][-28:] + ["7일 과정으로 확장된 학습 화면으로 전환했습니다."]
    new["redo_pending"] = bool(old.get("redo_pending", False))
    new["index"] = max(0, min(int(old.get("index", 0)), 2))
    if old.get("complete") and all(new["attempts"][i] for i in range(3)):
        # 이전 앱의 '첫 출근 완료'는 새 앱의 'DAY 1 완료'로 간주합니다.
        # DAY 2는 사용자가 '다음 날 출근' 버튼을 눌러 시작합니다.
        new["index"] = 2
        new["awaiting_next_day"] = True
        new["coins"] = int(load_scenario().get("daily_reward", 100))
        new["rewarded_days"] = [1]
        new["redo_pending"] = False
    return new


def load_state(request):
    """현재 브라우저의 Django 익명 세션에서 게임 상태를 불러옵니다."""
    state = request.session.get(SESSION_KEY)
    if not isinstance(state, dict) or state.get("version") != 2:
        old = request.session.get(LEGACY_SESSION_KEY)
        state = migrate_legacy_state(old) if isinstance(old, dict) else initial_state()
        save_state(request, state)
    return state


def save_state(request, state):
    """중첩 dict/list 수정도 반드시 저장되도록 세션 키 전체를 다시 할당합니다."""
    request.session[SESSION_KEY] = state
    request.session.modified = True


def redact_personal_info(value):
    """교육용 최소 마스킹. 모든 개인정보 탐지를 보장하지는 않습니다."""
    value = re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}", "[이메일]", value)
    value = re.sub(r"(?<!\d)01[016789][-\s]?\d{3,4}[-\s]?\d{4}(?!\d)", "[휴대전화]", value)
    return value


def clean_text(value, limit, name):
    """API로 넘어온 값이 문자열인지, 공백인지, 제한 길이인지 확인합니다."""
    if not isinstance(value, str):
        raise GameError(f"{name}을(를) 문자열로 입력해주세요.")
    value = value.strip()
    if not value:
        raise GameError(f"{name}을(를) 입력해주세요.")
    if len(value) > limit:
        raise GameError(f"{name}은(는) {limit}자까지 입력할 수 있어요.")
    return redact_personal_info(value)


class GameError(Exception):
    """게임 규칙 오류를 View에서 안전한 JSON 오류로 바꾸기 위한 예외."""
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def add_log(state, message):
    state["log"].append(message)
    state["log"] = state["log"][-36:]


def current_mission(state):
    return missions()[state["index"]]


def _all_term_definitions():
    """이전에 배운 회사어도 다음 DAY의 도감에서 확인할 수 있게 정의를 모읍니다."""
    terms = {}
    for mission in missions():
        terms.update(mission["terms"])
    return terms


def public_snapshot(state):
    """화면 표시용 **공개 가능** 데이터만 반환합니다.

    중요한 보안·학습 설계: 제출 전에는 모범 선택, 결과 문구를 전송하지 않습니다.
    구매 가능 상품은 서버 설정의 가격만 사용하므로 JS에서 임의로 할인할 수 없습니다.
    """
    scenario = load_scenario()
    day_index = mission_day_index(state["index"])
    day = scenario["days"][day_index]
    m = current_mission(state)
    local_mission_index = state["index"] - day_start(day_index)
    latest = state["attempts"][state["index"]][-1] if state["attempts"][state["index"]] else None
    known = _all_term_definitions()
    return {
        "scenario": {"name": scenario["company"], "version": scenario["version"], "days_total": len(scenario["days"])},
        "state": {
            "index": state["index"],
            "day": day_index + 1,
            "day_title": day["title"],
            "day_description": day["description"],
            "day_mission_index": local_mission_index,
            "missions_in_day": len(day["missions"]),
            "briefed": state["briefed"][state["index"]],
            "redo_pending": state["redo_pending"],
            "awaiting_next_day": state["awaiting_next_day"],
            "complete": state["complete"],
            "questions_count": len(state["questions"]),
            "learned_terms": state["learned_terms"],
            "learned_definitions": {term: known[term] for term in state["learned_terms"] if term in known},
            "log": state["log"],
            "attempt_counts": [len(x) for x in state["attempts"]],
            "day_progress": [sum(bool(state["attempts"][day_start(i)+j]) for j in range(len(d["missions"])))
                             for i, d in enumerate(scenario["days"])],
            "days": [{"title": d["title"], "description": d["description"], "mission_count": len(d["missions"])}
                     for d in scenario["days"]],
            "coins": state["coins"],
            "purchased": state["purchased"],
            "rewarded_days": state["rewarded_days"],
            "tier": 3 if day_index + 1 >= 7 else 2 if day_index + 1 >= 4 else 1,
        },
        "mission": {
            "title": m["title"], "speaker": m["speaker"], "message": m["message"],
            "goal": m["goal"], "terms": list(m["terms"]),
            "choices": [choice["text"] for choice in m["choices"]],
        },
        "last_result": latest,
        "history": [[{"interpretation": a["interpretation"], "reason": a["reason"],
                       "choice_text": a["choice_text"], "recommended": a["recommended"], "at": a["at"]}
                      for a in attempt_list] for attempt_list in state["attempts"]],
        "shop": list(SHOP_ITEMS),
    }


def _npc_reply(state, role, question):
    """미리 작성한 설명을 꺼내는 **규칙 기반 NPC**. 실제 AI Agent는 아닙니다."""
    m = current_mission(state)
    lower = question.lower().replace(" ", "")

    # 정답을 알려달라고 할 경우 답을 공개하지 않고 문맥 단서를 찾도록 유도합니다.
    if re.search(r"정답|답안|대신해줘|그냥해줘|뭐부터|알아서", lower):
        return "정답을 대신 말씀드리기보다, 문장에서 시간·대상·순서·조건을 구분해 보세요."
    if re.search(r"몇시|언제|기한|마감|시간", lower):
        return m["clarifications"]["deadline"]
    if re.search(r"누구에게|누구한테|누구의|누가승인", lower):
        return m["clarifications"]["approver"]

    # 특정 단어를 물어봤다면 해당 뜻을 반환하고, 앞으로 복습할 도감에 기록합니다.
    for term, definition in m["terms"].items():
        if term.lower() in lower:
            if term not in state["learned_terms"]:
                state["learned_terms"].append(term)
            return f"{term}: {definition} 이번 메시지에서 어떻게 쓰였는지도 생각해보세요."

    if re.search(r"누구|결재|승인|검토|확인", lower):
        return m["clarifications"]["approver"]
    if re.search(r"부서|상대|대상|담당자|받는사람|참조", lower):
        return m["clarifications"]["recipient"]
    if re.search(r"범위|수정|어떤내용|무엇|뭘", lower):
        return m["clarifications"]["scope"]
    return "현재 제공된 학습 자료에서는 그 질문에 답할 근거가 없어요. 특정 용어나 기한·대상을 질문해보세요."


def _award_day(state, day_number):
    """한 DAY의 마지막 미션을 완료할 때 100G를 딱 한 번만 지급합니다."""
    if day_number not in state["rewarded_days"]:
        reward = int(load_scenario()["daily_reward"])
        state["coins"] += reward
        state["rewarded_days"].append(day_number)
        add_log(state, f"DAY {day_number} 완료! 꾸미기용 가상 일급 {reward}G를 받았습니다.")


def apply_action(request, data):
    """프론트의 게임 조작을 서버에서 재검증합니다.

    JS에서 '정답'·'돈'·'진행일'을 결정하지 않습니다. 클라이언트는 오직
    사용자가 선택한 행동, 질문, 텍스트만 보낼 수 있습니다.
    """
    state = load_state(request)
    if not isinstance(data, dict):
        raise GameError("올바른 JSON 객체가 필요합니다.")
    action = data.get("action")
    idx = state["index"]
    mission = current_mission(state)
    extra = {}

    if action == "brief":
        if state["complete"] or state["awaiting_next_day"]:
            raise GameError("다음 출근날을 시작하거나 리포트를 확인하세요.", 409)
        state["briefed"][idx] = True
        add_log(state, f"DAY {mission_day_index(idx)+1} · 업무 메시지를 받았습니다.")

    elif action == "ask":
        if not state["briefed"][idx] or state["complete"] or state["awaiting_next_day"]:
            raise GameError("먼저 이번 미션의 업무 메시지를 받아주세요.", 409)
        role = data.get("role")
        if role not in ("manager", "coworker"):
            raise GameError("질문할 NPC가 올바르지 않습니다.")
        question = clean_text(data.get("question"), MAX_QUESTION_LENGTH, "질문")
        extra["reply"] = _npc_reply(state, role, question)
        state["questions"].append({"mission": idx, "role": role, "question": question})
        add_log(state, f"{'김 팀장' if role == 'manager' else '정 사원'}에게 질문했습니다.")

    elif action == "submit":
        if state["complete"] or state["awaiting_next_day"] or not state["briefed"][idx]:
            raise GameError("먼저 이번 미션의 업무 메시지를 받아주세요.", 409)
        if state["attempts"][idx] and not state["redo_pending"]:
            raise GameError("다시 제출하려면 먼저 UNDO를 눌러주세요.", 409)
        interpretation = clean_text(data.get("interpretation"), MAX_INTERPRET_LENGTH, "메시지 해석")
        reason = clean_text(data.get("reason"), MAX_REASON_LENGTH, "판단 이유")
        if len(interpretation) < 10 or len(reason) < 6:
            raise GameError("메시지 해석은 10자 이상, 판단 이유는 6자 이상 적어주세요.")
        choice = data.get("choice")
        if type(choice) is not int or not 0 <= choice < len(mission["choices"]):
            raise GameError("제시된 선택지 중 하나를 선택해주세요.")
        from django.utils import timezone
        selected = mission["choices"][choice]
        keyword_hits = sum(any(term.lower() in interpretation.lower() for term in group)
                           for group in mission["keywords"])
        state["attempts"][idx].append({
            "interpretation": interpretation, "reason": reason, "choice": choice,
            "choice_text": selected["text"], "recommended": selected["recommended"],
            "follow_up": selected["follow_up"],
            "keyword_hits": keyword_hits, "keyword_total": len(mission["keywords"]),
            "at": timezone.localtime().strftime("%Y-%m-%d %H:%M"),
        })
        state["redo_pending"] = False
        add_log(state, f"DAY {mission_day_index(idx)+1} · {len(state['attempts'][idx])}차 판단 제출")

    elif action == "undo":
        if not state["attempts"][idx] or state["awaiting_next_day"] or state["complete"]:
            raise GameError("재도전할 제출 기록이 없습니다.", 409)
        state["redo_pending"] = True
        add_log(state, "UNDO: 이전 판단을 보존하고 새로운 시도를 시작합니다.")

    elif action == "next":
        if state["awaiting_next_day"] or state["complete"]:
            raise GameError("이미 출근날을 마쳤습니다. 다음 날 출근하기를 이용해 주세요.", 409)
        if not state["attempts"][idx]:
            raise GameError("현재 미션을 먼저 제출해 주세요.", 409)
        day_idx = mission_day_index(idx)
        last_of_day = (idx == day_start(day_idx) + len(load_scenario()["days"][day_idx]["missions"]) - 1)
        if not last_of_day:
            state["index"] += 1
            state["redo_pending"] = False
            add_log(state, f"DAY {day_idx+1}의 다음 미션을 시작합니다.")
        else:
            _award_day(state, day_idx + 1)
            state["redo_pending"] = False
            if day_idx == len(load_scenario()["days"]) - 1:
                state["complete"] = True
                add_log(state, "DAY 7까지 학습 과정을 모두 완료했습니다!")
            else:
                state["awaiting_next_day"] = True

    elif action == "next_day":
        if not state["awaiting_next_day"] or state["complete"]:
            raise GameError("현재는 다음 출근날로 넘어갈 수 없습니다.", 409)
        state["index"] += 1
        state["awaiting_next_day"] = False
        state["redo_pending"] = False
        add_log(state, f"DAY {mission_day_index(state['index'])+1} · 새 출근날이 시작되었습니다.")

    elif action == "buy":
        # 일급/상품 가격을 요청 JSON에서 받지 않습니다. 반드시 서버 SHOP_ITEMS를 확인합니다.
        item_id = data.get("item_id")
        item = next((x for x in SHOP_ITEMS if x["id"] == item_id), None)
        if item is None:
            raise GameError("상점에 없는 상품입니다.")
        if item_id in state["purchased"]:
            raise GameError("이미 구매한 소품입니다.", 409)
        if state["coins"] < item["price"]:
            raise GameError("꾸미기 포인트가 부족합니다.", 409)
        state["coins"] -= item["price"]
        state["purchased"].append(item_id)
        add_log(state, f"상점에서 {item['name']}을(를) 구매했어요.")
        extra["purchase_message"] = f"{item['name']} 설치 완료! 사무실 디자인이 바뀌었습니다."

    elif action == "reset":
        state = initial_state()

    else:
        raise GameError("알 수 없는 게임 행동입니다.")

    save_state(request, state)
    return {**public_snapshot(state), **extra}
