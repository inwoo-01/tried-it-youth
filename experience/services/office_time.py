"""행동 기반 업무 시계. 실제 대기 시간은 사용하지 않고 검증된 서버 행동만 계산합니다."""

import copy
import json
import math
from functools import lru_cache

from django.conf import settings

from experience.services import office_space, office_workflow


@lru_cache(maxsize=1)
def rules():
    return json.loads((settings.SCENARIOS_DIR / "time_system_rules.json").read_text(encoding="utf-8"))


def minutes(value):
    parts = list(map(int, value.split(":")))
    return parts[0] * 60 + parts[1] + (parts[2] / 60 if len(parts) == 3 else 0)


def display(value):
    # 계산 정밀도는 유지하고 화면·기록의 시각은 분까지만 표시합니다.
    whole_minutes = math.floor(value)
    return f"{whole_minutes // 60:02d}:{whole_minutes % 60:02d}"


def defaults():
    return {"game_minutes": minutes(rules()["start"]), "walk_remainder": 0,
            "time_events": [], "task_timing": {}, "day_summaries": {}}


def tasks(state, scenario):
    return scenario["days"][state["day"] - 1]["missions"]


def timing(state, mission):
    return state["task_timing"].setdefault(mission["id"], {"submitted_at": None, "completed_at": None,
                                                               "late": False, "incomplete": False})


def done(state, mission):
    return office_workflow.complete(office_workflow.work(state, mission), mission["workflow"])


def cost(state, mission, payload):
    action = payload.get("action")
    w = office_workflow.work(state, mission)
    if action == "read":
        item = next((m for m in state["mail"] if m["id"] == payload.get("mail_id")), None)
        return rules()["action_minutes"]["read"] if item and not item["read"] and not state["day_finished"] else 0
    if action == "save_work":
        v = office_workflow.version(w)
        if v and (v["subject"], v["body"]) == (str(payload.get("subject", "")).strip(), str(payload.get("body", "")).strip()):
            return 0
    if action == "request_review":
        review = office_workflow.latest_review(w)
        if review and review["status"] != "error":
            return 0
    if action == "send" and any(d["request_id"] == payload.get("request_id") for d in w["deliveries"]):
        return 0
    if action == "retry_delivery":
        d = next((d for d in w["deliveries"] if d["id"] == payload.get("delivery_id")), None)
        return rules()["action_minutes"]["send"] if d and d["status"] == "error" else 0
    if action == "rest" and payload.get("place") in state["rest_used"].get(mission["id"], []):
        return 0
    if action == "move":
        path, previous, distance = payload.get("path"), state["position"], 0
        if not isinstance(path, list):
            return 0  # 실제 이동 검증에서 잘못된 입력을 거절합니다.
        for point in path:
            if not isinstance(point, dict) or any(type(point.get(k)) not in (int, float) for k in ("x", "y")):
                return 0
            distance += math.hypot(point["x"] - previous["x"], point["y"] - previous["y"])
            previous = point
        unit = rules()["tile_pixels"] * rules()["walk_tiles"]
        return int((state["walk_remainder"] + distance) // unit) * rules()["walk_minutes"] if math.isfinite(distance) else 0
    return rules()["action_minutes"].get(action, 0)


def advance(state, before, mission, payload, amount):
    if payload["action"] == "move":
        previous, distance = before["position"], 0
        for point in payload["path"]:
            distance += math.hypot(point["x"] - previous["x"], point["y"] - previous["y"])
            previous = point
        state["walk_remainder"] = (before["walk_remainder"] + distance) % (rules()["tile_pixels"] * rules()["walk_tiles"])
    start = before["game_minutes"]
    state["game_minutes"] = min(minutes(rules()["end"]), start + amount)
    if amount:
        state["time_events"].append({"day": state["day"], "mission_id": mission["id"], "action": payload["action"],
                                     "start": display(start), "end": display(state["game_minutes"]), "minutes": amount,
                                     "status": "completed"})
    t = timing(state, mission)
    milestone = mission["deadline"]["milestone"]
    submitted_action = "send" if payload["action"] == "retry_delivery" else payload["action"]
    if submitted_action == milestone and amount:
        if t["submitted_at"] is None:
            t["submitted_at"] = state["game_minutes"]
        t["last_submitted_at"] = state["game_minutes"]
        if state["game_minutes"] > minutes(mission["deadline"]["time"]):
            t["late"] = True
            event = office_space.event(state, f"late:{mission['id']}", "late_submission", rules()["late_stress"], mission["id"])
            if event:
                state.setdefault("messenger", []).append({"mission_id": mission["id"], "kind": "deadline",
                    "sender": {"id": mission["workflow"]["reviewer"], "name": "업무 일정 안내"},
                    "text": "마감 후 제출", "reply": f"{mission['deadline']['time']} 마감보다 늦은 {display(state['game_minutes'])}에 접수됐어요. 이 업무의 지연 스트레스 +1을 한 번 반영했습니다.",
                    "version": (office_workflow.version(office_workflow.work(state, mission)) or {}).get("version"), "at": display(state["game_minutes"])})
    if done(state, mission) and t["completed_at"] is None:
        t["completed_at"] = state["game_minutes"]


def checkout(state, scenario, early=False):
    key = str(state["day"])
    if key in state["day_summaries"]:
        state["day_finished"] = True
        return state["day_summaries"][key]
    rows = []
    for mission in tasks(state, scenario):
        t = timing(state, mission)
        finished = done(state, mission)
        t["incomplete"] = not finished
        w = office_workflow.work(state, mission)
        delayed = bool((office_workflow.latest_review(w) or {}).get("status") == "error"
                       or (office_workflow.delivery(w) or {}).get("status") == "error")
        t["system_delayed"] = delayed and not finished
        if not finished and not delayed and (not t["late"] or rules()["double_charge_late_and_incomplete"]):
            office_space.event(state, f"checkout:{state['day']}:{mission['id']}", "incomplete_task",
                               rules()["incomplete_stress"], mission["id"])
        rows.append({"id": mission["id"], "task": mission["task"], "deadline": mission["deadline"],
                     "deadline_status": "late" if t["late"] else "on_time" if t["submitted_at"] is not None else "not_submitted",
                     "completed": finished, **copy.deepcopy(t)})
    summary = {"day": state["day"], "checkout_time": display(state["game_minutes"]), "early": early,
               "tasks": rows, "completed": sum(r["completed"] for r in rows),
               "incomplete": sum(not r["completed"] for r in rows), "late": sum(r["late"] for r in rows)}
    state["day_summaries"][key] = summary
    summary["on_time"] = sum(r["deadline_status"] == "on_time" for r in rows)
    summary["unsubmitted"] = sum(r["deadline_status"] == "not_submitted" for r in rows)
    state["day_finished"] = True
    if state["day"] not in state["rewarded_days"]:
        state["rewarded_days"].append(state["day"])
        state["coins"] += scenario["daily_reward"]
    return summary


def interrupted(state, mission, payload, amount):
    start = state["game_minutes"]
    state["game_minutes"] = minutes(rules()["end"])
    record = {"day": state["day"], "mission_id": mission["id"], "action": payload["action"],
              "start": display(start), "end": rules()["end"], "minutes": state["game_minutes"] - start,
              "required_minutes": amount, "status": "incomplete"}
    if payload["action"] in ("save_work", "send_mail"):
        record["attempted_work"] = {"subject": payload["subject"].strip(), "body": payload["body"].strip()}
    state["time_events"].append(record)
    return record


def public(state):
    return {"now": display(state["game_minutes"]), "minutes": state["game_minutes"],
            "start": rules()["start"], "end": rules()["end"], "action_minutes": rules()["action_minutes"],
            "walk_tiles": rules()["walk_tiles"], "walk_minutes": rules()["walk_minutes"],
            "summary": state["day_summaries"].get(str(state["day"])),
            "day_summaries": copy.deepcopy(state["day_summaries"]), "events": copy.deepcopy(state["time_events"])}
