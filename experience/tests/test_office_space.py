"""휴식·스트레스의 서버 규칙과 실제 출입 가능한 맵 경로를 검증합니다."""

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

from experience.services import office_mail, office_space, office_workflow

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


def send(client, success=False, **extra):
    current = state(client)
    post(client, "read", mail_id="task-" + current["mission"]["id"])
    mission = office_mail.current_mission(client.session[office_mail.SESSION_KEY])
    body = "업무 내용을 이해하지 않고 임의로 처리했습니다."
    if success:
        body = "안녕하세요. " + " / ".join(group.split("|")[0] for group in mission["must"])
    # 보완 실패는 새 버전의 검토 결과로 기록합니다.
    body += " " + str(len(current["workflow"]["versions"]))
    saved = post(client, "save_work", subject="업무 확인", body=body,
                 work_version=(current["workflow"]["current"] or {}).get("version", 0))
    v = saved["workflow"]["current"]["version"]
    result = post(client, "request_review", work_version=v)
    if success:
        post(client, "send", recipient=current["mission"]["to"], work_version=v, request_id=uuid4().hex)
        result = post(client, "report_sent", work_version=v)
    return result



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
    return post(client, "visit", place=place)


def test_initial_stress_and_existing_session_upgrade(client):
    current = start(client)
    assert current["state"]["stress"] == 0
    assert current["state"]["rest_available"] == {"toilet": True, "pantry": True}
    session = client.session
    saved = copy.deepcopy(session[office_mail.SESSION_KEY])
    for key in office_space.defaults():
        saved.pop(key)
    session[office_mail.SESSION_KEY] = saved
    session.save()
    upgraded = state(client)
    assert upgraded["mail"] == current["mail"]
    assert upgraded["state"]["stress"] == 0
    assert state(client) == upgraded


def test_correction_increases_once_per_reply_and_undo_keeps_history(client):
    start(client)
    failed = send(client)
    assert failed["state"]["stress"] == 1
    assert failed["workflow"]["review"]["status"] == "needs_revision"
    for _ in range(2):
        post(client, "request_review", work_version=failed["workflow"]["current"]["version"])
    assert state(client)["state"]["stress"] == 1
    undone = post(client, "undo")
    assert undone["state"]["stress_events"] == failed["state"]["stress_events"]
    assert send(client)["state"]["stress"] == 2
    assert send(client, True)["state"]["stress"] == 2


def test_wrong_recipient_is_not_a_language_correction(client):
    current = start(client)
    other = next(p["id"] for p in current["contacts"] if p["id"] != current["mission"]["to"])
    post(client, "save_work", work_version=0, subject="수신인 확인", body="잘못 선택한 직원에게 보낸 메일입니다.")
    result = post(client, "send", recipient=other, work_version=1, request_id=uuid4().hex)
    assert result["state"]["stress"] == 0
    assert result["workflow"]["delivery"]["status"] == "wrong_recipient"


def test_ai_reply_words_do_not_decide_stress(client,monkeypatch):
    start(client)
    from experience.services.workflow_ai import DemoWorkflowAI
    monkeypatch.setattr(DemoWorkflowAI, "review", lambda *args: {
        "reply":"혼났다라는 단어가 있어도 이번 업무 전달은 성공했습니다.", "status":"approved"})
    result = send(client)
    assert result["workflow"]["review"]["status"] == "approved"
    assert result["state"]["stress"] == 0


def test_both_rooms_reduce_stress_once_and_visits_survive_reload(client):
    start(client)
    for _ in range(5):
        send(client)
    for place, expected, delta in [("toilet",4,-1), ("pantry",1,-3)]:
        go(client, place)
        rested = post(client, "rest", place=place, stress=-999)
        assert rested["state"]["stress"] == expected
        assert rested["rest_result"]["delta"] == delta
        assert not rested["state"]["rest_available"][place]
        again = post(client, "rest", place=place)
        assert again["state"]["stress"] == expected and not again["rest_result"]["applied"]
        assert state(client)["state"]["visits"] == rested["state"]["visits"]
        assert state(client)["state"]["position"] == rested["state"]["position"]
    assert state(client)["state"]["last_place"] == "pantry"


def test_zero_and_maximum_stress_and_no_game_over(client, monkeypatch):
    from experience.services import office_time
    # 상한의 반복 실패는 시간 한도와 분리합니다. 실제 시간 경계는 test_office_time에서 검증합니다.
    monkeypatch.setattr(office_time, "cost", lambda *args: 0)
    start(client)
    go(client,"toilet")
    rested = post(client,"rest",place="toilet")
    assert rested["state"]["stress"] == 0 and rested["rest_result"]["delta"] == 0
    for _ in range(12):
        send(client)
    assert state(client)["state"]["stress"] == 10
    assert len(state(client)["state"]["stress_events"]) == 13
    send(client,True)
    assert post(client,"next")["state"]["mission_index"] == 1


def test_next_mission_and_next_day_keep_stress_but_allow_new_rest(client, monkeypatch):
    from experience.services import office_time
    # 여러 날의 휴식·스트레스 보존을 시간 한도와 분리해 확인합니다.
    monkeypatch.setattr(office_time, "cost", lambda *args: 0)
    start(client)
    for _ in range(4):
        send(client)
    go(client,"pantry")
    post(client,"rest",place="pantry")
    send(client,True)
    advanced = post(client,"next")
    assert advanced["state"]["stress"] == 1
    assert advanced["state"]["rest_available"]["pantry"]
    assert post(client,"rest",place="pantry")["state"]["stress"] == 0
    for _ in range(2):
        send(client,True)
        if not state(client)["state"]["day_finished"]:
            post(client,"next")
    # 다음 날에도 스트레스·휴식·방문 기록 자체는 초기화하지 않습니다.
    before = state(client)["state"]
    after = post(client,"next_day")["state"]
    assert after["stress_events"] == before["stress_events"]
    assert after["position"] == before["position"]
    assert after["rest_available"] == {"toilet":True,"pantry":True}
    reset = post(client,"reset")["state"]
    assert reset["stress"] == 0 and reset["visits"] == [] and reset["stress_events"] == []


@pytest.mark.parametrize("place", ["toilet", "pantry"])
def test_cannot_rest_remotely_or_with_stale_mission(client, place):
    start(client)
    before = state(client)
    post(client,"rest",status=409,place=place)
    assert state(client) == before
    go(client,place)
    post(client,"rest",status=409,place=place,mission_id="d7-m3")
    post(client,"rest",status=400,place=[])


@pytest.mark.parametrize("path", [None, [], [{"x":True,"y":410}], [{"x":float("nan"),"y":410}],
                                  [{"x":1160,"y":405}], [{"x":320,"y":410,"stress":-1}]])
def test_invalid_move_has_no_partial_save(client,path):
    start(client)
    before = state(client)
    post(client,"move",status=400,path=path)
    assert state(client) == before


def test_wall_crossing_and_ai_failure_do_not_change_stress(client,monkeypatch):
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


def test_duplicate_event_id_cannot_increase_stress():
    saved = {**office_space.defaults()}
    office_space.event(saved,"same-reply","npc_correction",1,"d1-m1")
    office_space.event(saved,"same-reply","npc_correction",1,"d1-m1")
    assert saved["stress"] == 1 and len(saved["stress_events"]) == 1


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


def test_pantry_relief_is_clamped_to_remaining_stress(client):
    start(client)
    send(client); send(client)
    go(client,"pantry")
    result = post(client,"rest",place="pantry")
    assert result["state"]["stress"] == 0
    assert result["rest_result"]["delta"] == -2
    assert result["state"]["rest_relief"] == {"toilet":1,"pantry":3}


def test_map_change_resets_only_position_and_keeps_learning_and_stress(client):
    start(client)
    original = send(client)
    session = client.session
    saved = session[office_mail.SESSION_KEY]
    saved.update(position={"x":1160,"y":800},map_version=1)
    session[office_mail.SESSION_KEY] = saved
    session.save()
    updated = state(client)
    assert updated["state"]["position"] == office_space.office_map()["spawn"]
    assert updated["state"]["map_version"] == office_space.office_map()["version"]
    assert updated["state"]["stress_events"] == original["state"]["stress_events"]
    assert updated["state"]["stress"] == original["state"]["stress"]
    assert updated["mail"] == original["mail"]
    assert state(client) == updated


def test_room_controls_have_no_walk_buttons_or_visible_titles(client):
    body = client.get(reverse("experience:office_page")).content.decode()
    assert "data-walk" not in body
    assert "화장실까지 걷기" not in body
    assert "탕비실까지 걷기" not in body
    assert "내 자리 근처로 걷기" not in body
    assert "<b>화장실</b>" not in body and "<b>탕비실</b>" not in body
    assert 'aria-label="화장실 이용"' in body and 'aria-label="탕비실 이용"' in body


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
