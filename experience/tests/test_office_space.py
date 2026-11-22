"""사무실 이동과 지도 장식을 검증합니다."""

import copy
import json
from uuid import uuid4
import math
import shutil
import subprocess
from collections import deque

import pytest
from django.urls import reverse
from django.conf import settings

from experience.services import office_mail, office_space

pytestmark = pytest.mark.django_db


def state(client):
    return client.get(reverse("experience:mail_state")).json()


def post(client, action, status=200, **payload):
    current = state(client)
    response = client.post(reverse("experience:mail_action"), json.dumps({
        "action": action, "revision": current["state"]["revision"],
        "mission_id": current["mission"]["id"], **payload,
    }), content_type="application/json")
    assert response.status_code == status, response.content.decode()
    return response.json()


def start(client):
    post(client, "choose_character", gender="female")
    current = post(client, "finish_intro")
    return post(client, "read", mail_id="task-" + current["mission"]["id"])


def walk(client, waypoints):
    current = state(client)["state"]["position"]
    path = []
    for x, y in waypoints:
        steps = max(1, math.ceil(math.hypot(x-current["x"], y-current["y"])/20))
        path.extend({"x": current["x"]+(x-current["x"])*i/steps,
                     "y": current["y"]+(y-current["y"])*i/steps} for i in range(1,steps+1))
        current = {"x": x, "y": y}
    for index in range(0, len(path),128):
        post(client, "move", path=path[index:index+128])


def go(client, place):
    current = state(client)["state"]["position"]
    layout = office_space.office_map()
    # 방 안에서는 출입문 높이로 나온 뒤, 그 방의 복도 경로(route)를 거꾸로 따라 중앙 동선으로 복귀합니다.
    for room in layout["rooms"]:
        x,y,w,h = room["rect"]
        if x < current["x"] < x+w and y < current["y"] < y+h:
            walk(client,[(current["x"],room["door_y"])] + [tuple(p) for p in reversed(room["route"])])
            break
    target = layout["places"][place]
    room = next(room for room in layout["rooms"] if room["id"] == target["room"])
    walk(client, [tuple(p) for p in room["route"]] + [(target["x"],room["door_y"]),(target["x"],target["y"])])
    return state(client)


def test_existing_session_keeps_progress_and_hides_stress(client):
    current = start(client)
    retired_fields = {"stress", "stress_events", "rest_used", "rest_relief", "rest_available", "last_place", "visits"}
    assert retired_fields.isdisjoint(current["state"])
    assert retired_fields.isdisjoint(client.session[office_mail.SESSION_KEY])
    session = client.session
    saved = copy.deepcopy(session[office_mail.SESSION_KEY])
    for key in office_space.defaults():
        saved.pop(key)
    saved.update(stress=3, stress_events=[], rest_used={"d1-m1": ["toilet"]},
                 last_place="toilet", visits=[{"place": "toilet", "mission_id": "d1-m1"}])
    saved["log"].append("DAY 1 · 휴식 · 스트레스 +0 · 잠깐 쉬었어요. (스트레스 0 유지)")
    saved.setdefault("messenger", []).append({
        "mission_id": "d1-m1", "kind": "deadline",
        "reply": "17:00 마감보다 늦게 접수됐어요. 이 업무의 지연 스트레스 +1을 한 번 반영했습니다.",
    })
    session[office_mail.SESSION_KEY] = saved
    session.save()
    upgraded = state(client)
    assert upgraded["mail"] == current["mail"]
    assert retired_fields.isdisjoint(upgraded["state"])
    assert upgraded["state"]["position"] == current["state"]["position"]
    assert upgraded["state"]["log"][-1] == "DAY 1 · 휴식 · 잠깐 쉬었어요."
    assert upgraded["messenger"][-1]["reply"] == "17:00 마감보다 늦게 접수됐어요."
    assert state(client) == upgraded


def test_wrong_recipient_is_not_a_language_correction(client):
    current = start(client)
    other = next(p["id"] for p in current["contacts"] if p["id"] != current["mission"]["to"])
    post(client, "save_work", work_version=0, subject="수신인 확인", body="잘못 선택한 직원에게 보낸 메일입니다.")
    result = post(client, "send", recipient=other, work_version=1, request_id=uuid4().hex)
    assert result["workflow"]["delivery"]["status"] == "wrong_recipient"


def test_decorative_rooms_remain_reachable_without_visit_or_rest_actions(client):
    start(client)
    for place in ("toilet", "pantry"):
        current = go(client, place)
        target = current["office_map"]["places"][place]
        assert current["state"]["position"] == {"x": target["x"], "y": target["y"]}
        assert target["interactive"] is False
        for action in ("visit", "rest"):
            post(client, action, status=400, place=place)
        assert state(client) == current


@pytest.mark.parametrize("path", [None, [], [{"x":True,"y":410}], [{"x":float("nan"),"y":410}],
                                  [{"x":1160,"y":405}], [{"x":320,"y":410,"stress":-1}]])
def test_invalid_move_has_no_partial_save(client,path):
    start(client)
    before = state(client)
    post(client,"move",status=400,path=path)
    assert state(client) == before


def test_wall_crossing_and_ai_failure_do_not_change_state(client,monkeypatch):
    start(client)
    walk(client,[(800,400),(780,400)])
    before = state(client)
    post(client,"move",status=409,path=[{"x":755,"y":400}])
    assert state(client) == before

    def fail(*args):
        raise office_mail.GameError("AI 연결 실패",503)
    monkeypatch.setattr(office_mail,"call_ai",fail)
    post(client,"ask",status=503,question="기록하면 안 되는 실패한 질문입니다.")
    assert state(client) == before


def test_javascript_routes_are_accepted_by_python_collision_rules():
    node = shutil.which("node")
    if not node:
        pytest.skip("JavaScript/Python 경로 통합 검증에는 Node.js가 필요합니다.")
    script = """
const w = require('./static/js/office_world.js');
const map = require('./scenarios/office_map_v1.json');
let previous = map.spawn;
const paths = [];
for (const place of ['toilet','pantry']) {
  const target = map.places[place], path = [];
  const currentRoom = map.rooms.find(r=>previous.x>r.rect[0]&&previous.x<r.rect[0]+r.rect[2]&&previous.y>r.rect[1]&&previous.y<r.rect[1]+r.rect[3]);
  const room = map.rooms.find(r=>r.id===target.room);
  const toPoint = ([x,y]) => ({x,y});
  const waypoints = currentRoom ? [{x:previous.x,y:currentRoom.door_y}, ...[...currentRoom.route].reverse().map(toPoint)] : [];
  waypoints.push(...room.route.map(toPoint),{x:target.x,y:room.door_y},{x:target.x,y:target.y});
  for (const to of waypoints) {
    const steps = Math.max(1,Math.ceil(Math.hypot(to.x-previous.x,to.y-previous.y)/20));
    const from = previous;
    for(let i=1;i<=steps;i++) {
      const point = {x:from.x+(to.x-from.x)*i/steps,y:from.y+(to.y-from.y)*i/steps};
      if (!w.clearLine(map,previous,point)) throw new Error('Blocked keyboard route');
      path.push(point); previous=point;
    }
  }
  paths.push(path);
}
process.stdout.write(JSON.stringify(paths));
"""
    result = subprocess.run([node,"-e",script],cwd=settings.BASE_DIR,capture_output=True,text=True,check=True,timeout=10)
    saved = office_space.defaults()
    for path in json.loads(result.stdout):
        assert path
        for index in range(0,len(path),128):
            office_space.move(saved,path[index:index+128])
    target = office_space.office_map()["places"]["pantry"]
    assert saved["position"] == {"x":target["x"],"y":target["y"]}


def test_map_change_resets_only_position_and_keeps_learning(client):
    start(client)
    original = post(client, "ask", question="EOD가 무슨 뜻인가요?")
    session = client.session
    saved = session[office_mail.SESSION_KEY]
    saved.update(position={"x":1160,"y":800},map_version=1)
    session[office_mail.SESSION_KEY] = saved
    session.save()
    updated = state(client)
    assert updated["state"]["position"] == office_space.office_map()["spawn"]
    assert updated["state"]["map_version"] == office_space.office_map()["version"]
    assert updated["questions"] == original["questions"]
    assert updated["state"]["learned_terms"] == original["state"]["learned_terms"]
    assert updated["mail"] == original["mail"]
    assert state(client) == updated


def test_room_markers_are_visible_without_controls_or_titles(client):
    body = client.get(reverse("experience:office_page")).content.decode()
    assert "스트레스" not in body
    assert "data-walk" not in body
    assert "화장실까지 걷기" not in body
    assert "탕비실까지 걷기" not in body
    assert "내 자리 근처로 걷기" not in body
    assert "<b>화장실</b>" not in body and "<b>탕비실</b>" not in body
    for place in ("toilet", "pantry"):
        assert f'data-sprite="{place}"' in body
        assert f'data-map-marker="{place}"' in body
        assert f'data-place="{place}"' not in body


def test_all_six_rooms_and_interaction_points_are_reachable():
    layout = office_space.office_map()
    assert {room["id"] for room in layout["rooms"]} == {"office","meeting","marketing","hr","toilet","pantry"}
    start = (layout["spawn"]["x"],layout["spawn"]["y"])
    reached = {start}
    queue = deque([start])
    while queue:
        x,y = queue.popleft()
        for dx,dy in ((20,0),(-20,0),(0,20),(0,-20)):
            target = (x+dx,y+dy)
            if target not in reached and office_space.can_stand(*target):
                reached.add(target)
                queue.append(target)
    for room in layout["rooms"]:
        x,y,w,h = room["rect"]
        assert any(x < px < x+w and y < py < y+h for px,py in reached), room["id"]
    for name,target in layout["places"].items():
        assert office_space.can_stand(target["x"],target["y"]), name
        assert any(math.hypot(px-target["x"],py-target["y"]) <= target.get("radius",85) for px,py in reached), name
