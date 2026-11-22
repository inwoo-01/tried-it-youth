"""꾸미기 소품 자리(정해진 자리 중 고르기)와 진행 기록 유지 기간을 검증합니다."""

import json
from datetime import timedelta

import pytest
from django.conf import settings
from django.contrib.sessions.models import Session
from django.urls import reverse
from django.utils import timezone

from experience.services import office_mail

pytestmark = pytest.mark.django_db


def state(client):
    response = client.get(reverse("experience:mail_state"))
    assert response.status_code == 200
    return response.json()


def post(client, action, status=200, **payload):
    current = state(client)
    response = client.post(reverse("experience:mail_action"), data=json.dumps({
        "action": action, "revision": current["state"]["revision"],
        "mission_id": current["mission"]["id"], **payload,
    }), content_type="application/json")
    assert response.status_code == status, response.content.decode()
    return response


def start_with_coins(client, coins=1000):
    post(client, "choose_character", gender="female")
    # 하루를 다 마치지 않아도 상점을 시험할 수 있게 세션의 일급만 채운다
    session = client.session
    saved = session[office_mail.SESSION_KEY]
    saved["coins"] = coins
    session[office_mail.SESSION_KEY] = saved
    session.save()


def test_every_shop_item_has_several_slots_inside_the_map():
    layout = office_mail.office_space.office_map()
    for item in office_mail.SHOP_ITEMS:
        slots = office_mail.DECOR_SLOTS[item["id"]]
        assert len(slots) >= 2, item["id"]
        assert len({slot["id"] for slot in slots}) == len(slots)
        for slot in slots:
            assert 0 < slot["x"] < layout["width"] and 0 < slot["y"] < layout["height"]
            assert slot["label"]
    # 바닥에 새로 놓는 소품(화분·조명·소파)은 지도 가구·벽과 겹치지 않는 빈 바닥에만 놓인다
    blocked = layout["walls"] + [o["rect"] for o in layout["objects"]]
    # 소파는 정면·뒤쪽(120×56)과 옆(56×84) 두 크기가 모두 들어가야 한다
    for item_id, (w, h) in [("plant", (32, 40)), ("lamp", (35, 61)), ("sofa", (120, 56)), ("sofa", (56, 84))]:
        for slot in office_mail.DECOR_SLOTS[item_id]:
            x, y = slot["x"] - w / 2, slot["y"] - h / 2
            hits = [r for r in blocked if x < r[0] + r[2] and x + w > r[0] and y < r[1] + r[3] and y + h > r[1]]
            assert not hits, (item_id, slot["id"], hits)


def test_shop_lists_slots_and_new_purchase_starts_at_default_slot(client):
    start_with_coins(client)
    shop = {item["id"]: item for item in state(client)["shop"]}
    assert [slot["id"] for slot in shop["plant"]["slots"]] == [s["id"] for s in office_mail.DECOR_SLOTS["plant"]]
    data = post(client, "buy", item_id="plant").json()
    assert data["state"]["placements"]["plant"]["slot"] == office_mail.DECOR_SLOTS["plant"][0]["id"]
    assert "art" not in data["state"]["placements"]  # 안 산 소품은 자리가 없다


def test_place_moves_item_and_keeps_it_after_reload(client):
    start_with_coins(client)
    post(client, "buy", item_id="plant")
    data = post(client, "place", item_id="plant", slot_id="pantry-sofa-side").json()
    placed = data["state"]["placements"]["plant"]
    assert placed == {"slot": "pantry-sofa-side", "label": "탕비실 · 소파 옆", "x": 1530, "y": 820}
    assert state(client)["state"]["placements"]["plant"]["slot"] == "pantry-sofa-side"
    # 같은 자리로 다시 두면 기록을 늘리지 않는다
    logs = len(data["state"]["log"])
    again = post(client, "place", item_id="plant", slot_id="pantry-sofa-side").json()
    assert len(again["state"]["log"]) == logs


def test_place_rejects_unowned_item_and_unknown_slot(client):
    start_with_coins(client)
    post(client, "place", status=409, item_id="plant", slot_id="desk-right")
    post(client, "buy", item_id="plant")
    post(client, "place", status=400, item_id="plant", slot_id="hr-wall")  # 포스터 자리
    post(client, "place", status=400, item_id="plant", slot_id="nowhere")
    post(client, "place", status=409, item_id="unknown", slot_id="desk-right")


def test_place_works_after_the_day_is_finished(client):
    start_with_coins(client)
    post(client, "buy", item_id="sofa")
    session = client.session
    saved = session[office_mail.SESSION_KEY]
    saved["day_finished"] = True
    session[office_mail.SESSION_KEY] = saved
    session.save()
    data = post(client, "place", item_id="sofa", slot_id="marketing-middle").json()
    assert data["state"]["placements"]["sofa"]["slot"] == "marketing-middle"


def test_reset_clears_placements(client):
    start_with_coins(client)
    post(client, "buy", item_id="plant")
    post(client, "place", item_id="plant", slot_id="meeting-floor")
    data = post(client, "reset").json()
    assert data["state"]["placements"] == {} and data["state"]["purchased"] == []


def test_progress_is_kept_14_days_from_the_last_visit_or_save(client):
    start_with_coins(client)
    key = client.cookies[settings.SESSION_COOKIE_NAME].value
    age = settings.SESSION_COOKIE_AGE

    def days_left():
        return (Session.objects.get(session_key=key).expire_date - timezone.now()).total_seconds() / 86400

    # 오래전에 시작해 만료가 가까운 세션: 저장(행동)하면 그때부터 다시 14일
    Session.objects.filter(session_key=key).update(expire_date=timezone.now() + timedelta(days=1))
    response = post(client, "buy", item_id="plant")
    assert days_left() == pytest.approx(age / 86400, abs=0.01)
    assert int(response.cookies[settings.SESSION_COOKIE_NAME]["max-age"]) == age
    # 접속만 해도(상태 조회) 다시 14일
    Session.objects.filter(session_key=key).update(expire_date=timezone.now() + timedelta(days=1))
    response = client.get(reverse("experience:mail_state"))
    assert days_left() == pytest.approx(age / 86400, abs=0.01)
    assert response.cookies[settings.SESSION_COOKIE_NAME].value == key
    # 만료일만 늘렸고 저장 내용은 그대로다
    assert state(client)["state"]["purchased"] == ["plant"]


def test_sofa_can_face_four_ways_and_keeps_its_facing(client):
    start_with_coins(client)
    data = post(client, "buy", item_id="sofa").json()
    assert data["state"]["placements"]["sofa"]["facing"] == "down"  # 기본은 정면
    assert {item["id"]: item["rotatable"] for item in data["shop"]} == {
        "plant": False, "art": False, "rug": False, "desk-clock": False, "lamp": False, "sofa": True}
    data = post(client, "place", item_id="sofa", slot_id="meeting-front", facing="left").json()
    assert data["state"]["placements"]["sofa"] == {
        "slot": "meeting-front", "label": "회의실 · 테이블 앞", "x": 1160, "y": 265, "facing": "left"}
    # 방향을 보내지 않고 자리만 옮기면 방향은 그대로
    data = post(client, "place", item_id="sofa", slot_id="hr-open").json()
    assert data["state"]["placements"]["sofa"]["facing"] == "left"
    # 같은 자리에서 방향만 바꾸는 것도 저장된다
    data = post(client, "place", item_id="sofa", slot_id="hr-open", facing="up").json()
    assert data["state"]["placements"]["sofa"]["facing"] == "up"
    assert state(client)["state"]["placements"]["sofa"]["facing"] == "up"


def test_facing_is_validated(client):
    start_with_coins(client)
    post(client, "buy", item_id="sofa")
    post(client, "buy", item_id="plant")
    post(client, "place", status=400, item_id="sofa", slot_id="hr-open", facing="diagonal")
    post(client, "place", status=400, item_id="plant", slot_id="desk-right", facing="left")  # 화분은 못 돌린다
    assert "facing" not in state(client)["state"]["placements"]["plant"]


def test_old_placement_format_still_loads(client):
    start_with_coins(client)
    post(client, "buy", item_id="sofa")
    # 방향 기능 전 세션은 자리 ID 문자열만 저장돼 있다. 없는 자리면 기본 자리로 보인다
    session = client.session
    saved = session[office_mail.SESSION_KEY]
    saved["placements"] = {"sofa": "pantry-sofa"}
    session[office_mail.SESSION_KEY] = saved
    session.save()
    placed = state(client)["state"]["placements"]["sofa"]
    assert placed["slot"] == office_mail.DECOR_SLOTS["sofa"][0]["id"] and placed["facing"] == "down"
