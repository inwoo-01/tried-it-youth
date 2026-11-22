"""맵 이동 규칙. 메일 서비스가 같은 세션 안에서 호출합니다."""

import copy
import json
import math
from functools import lru_cache

from django.conf import settings

from experience.services.office_game import GameError

@lru_cache(maxsize=1)
def office_map():
    # 화면과 서버가 동일한 좌표·충돌 자료를 사용해야 벽을 통과하는 오차가 없습니다.
    layout = json.loads((settings.SCENARIOS_DIR / "office_map_v1.json").read_text(encoding="utf-8"))
    # 그린 가구의 rect를 충돌에도 사용해 표시 좌표와 서버 판정이 어긋나지 않게 합니다.
    layout["obstacles"] = layout["walls"] + [item["rect"] for item in layout["objects"] if item.get("solid")]
    return layout


def defaults():
    return {"position": dict(office_map()["spawn"]), "map_version": office_map()["version"]}


def can_stand(x, y):
    layout = office_map()
    left, top, right, bottom = layout["bounds"]
    radius = layout["radius"]
    return (left + radius <= x <= right - radius and top + radius <= y <= bottom - radius
            and not any(x + radius > ox and x - radius < ox + width
                        and y + radius > oy and y - radius < oy + height
                        for ox, oy, width, height in layout["obstacles"]))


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


def public_state(state):
    # 응답의 위치는 세션 원본과 분리합니다.
    return {key: copy.deepcopy(state[key]) for key in defaults()}
