"""맵 이동과 휴식·가상 스트레스 규칙. 메일 서비스가 같은 세션 안에서 호출합니다."""

import copy
import json
import math
from functools import lru_cache

from django.conf import settings
from django.utils import timezone

from experience.services.office_game import GameError

REST_PLACES = ("toilet", "pantry")
REST_RELIEF = {"toilet": 1, "pantry": 3}


@lru_cache(maxsize=1)
def office_map():
    # 화면과 서버가 동일한 좌표·충돌 자료를 사용해야 벽을 통과하는 오차가 없습니다.
    layout = json.loads((settings.SCENARIOS_DIR / "office_map_v1.json").read_text(encoding="utf-8"))
    # 그린 가구의 rect를 충돌에도 사용해 표시 좌표와 서버 판정이 어긋나지 않게 합니다.
    layout["obstacles"] = layout["walls"] + [item["rect"] for item in layout["objects"] if item.get("solid")]
    return layout


def defaults():
    return {"stress": 0, "position": dict(office_map()["spawn"]), "map_version": office_map()["version"], "last_place": None,
            "visits": [], "rest_used": {}, "stress_events": []}


def can_stand(x, y):
    layout = office_map()
    left, top, right, bottom = layout["bounds"]
    radius = layout["radius"]
    return (left + radius <= x <= right - radius and top + radius <= y <= bottom - radius
            and not any(x + radius > ox and x - radius < ox + width
                        and y + radius > oy and y - radius < oy + height
                        for ox, oy, width, height in layout["obstacles"]))


def at_desk(point):
    desk = office_map()["places"]["desk"]
    return math.hypot(point["x"] - desk["x"], point["y"] - desk["y"]) <= desk.get("radius", 85)


def move(state, path):
    """이동 경로를 나누어 검사해 벽을 건너뛰는 좌표와 비정상 값을 거부합니다."""
    if not isinstance(path, list) or not 1 <= len(path) <= 256:
        raise GameError("이동 경로는 1~256개 좌표로 보내 주세요.")
    current = state["position"]
    for point in path:
        if (not isinstance(point, dict) or set(point) != {"x", "y"}
                or any(type(point[key]) not in (int, float) or abs(point[key]) > 10000
                       or not math.isfinite(point[key]) for key in ("x", "y"))):
            raise GameError("올바른 이동 좌표가 필요합니다.")
        distance = math.hypot(point["x"] - current["x"], point["y"] - current["y"])
        if distance > 30:
            raise GameError("이동 경로를 따라 한 걸음씩 이동해 주세요.")
        # 끝점만 검사하면 얇은 벽을 뛰어넘을 수 있으므로 선분 전체를 검사합니다.
        steps = max(1, math.ceil(distance / 4))
        for i in range(1, steps + 1):
            if not can_stand(current["x"] + (point["x"] - current["x"]) * i / steps,
                             current["y"] + (point["y"] - current["y"]) * i / steps):
                raise GameError("벽이나 가구를 통과할 수 없습니다.", 409)
        current = {"x": point["x"], "y": point["y"]}
    state["position"] = current


def event(state, event_id, kind, delta, mission_id, place=None):
    # 회신 ID·미션별 휴식 ID로 이미 반영한 이벤트를 구별합니다.
    if any(item["id"] == event_id for item in state["stress_events"]):
        return None
    before = state["stress"]
    state["stress"] = max(0, min(10, before + delta))
    item = {"id": event_id, "kind": kind, "delta": state["stress"] - before,
            "before": before, "after": state["stress"], "mission_id": mission_id,
            "place": place, "at": timezone.localtime().isoformat(timespec="seconds")}
    state["stress_events"].append(item)
    return item


def visit(state, place, mission_id):
    if not isinstance(place, str) or place not in REST_PLACES:
        raise GameError("화장실 또는 탕비실을 선택해 주세요.")
    target = office_map()["places"][place]
    position = state["position"]
    if math.hypot(position["x"] - target["x"], position["y"] - target["y"]) > target["radius"]:
        raise GameError("해당 장소까지 이동한 뒤 이용해 주세요.", 409)
    state["last_place"] = place
    record = {"place": place, "mission_id": mission_id, "at": timezone.localtime().isoformat(timespec="seconds")}
    # 같은 장소에서 팝업을 반복 열어도 방문 기록을 불필요하게 늘리지 않습니다.
    if not state["visits"] or any(state["visits"][-1][key] != record[key] for key in ("place", "mission_id")):
        state["visits"].append(record)
    return target


def rest(state, place, mission_id):
    target = visit(state, place, mission_id)
    used = state["rest_used"].setdefault(mission_id, [])
    if place in used:
        return {"applied": False, "delta": 0, "message": "이번 미션에서 이곳의 휴식 효과를 이미 사용했어요."}
    used.append(place)
    record = event(state, f"rest:{mission_id}:{place}", "rest", -REST_RELIEF[place], mission_id, place)
    message = ("잠깐 혼자만의 시간을 보냈더니 긴장이 조금 풀렸다." if place == "toilet"
               else "차 한 잔을 마시니 마음이 조금 편해졌다.")
    if record["delta"] == 0:
        message += " 지금은 마음이 편안한 상태예요. (스트레스 0 유지)"
    return {"applied": True, "delta": record["delta"], "message": message, "name": target["name"]}


def public_state(state, mission_id):
    # 스냅샷은 복사해서 돌려주므로 응답을 구성하다 원본 세션이 바뀌지 않습니다.
    return {**{key: copy.deepcopy(state[key]) for key in defaults()},
            "rest_available": {place: place not in state["rest_used"].get(mission_id, []) for place in REST_PLACES},
            "rest_relief": dict(REST_RELIEF)}
