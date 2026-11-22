"""버전별 검토·부서 전달·최종 보고. AI는 의견만 반환하고 상태는 서버가 결정합니다."""

import copy
import hashlib
import logging
from uuid import uuid4

from django.conf import settings
from django.utils.module_loading import import_string

from experience.services.office_game import GameError, clean_text

logger = logging.getLogger(__name__)
STATUS_NEXT = {"accepted": "report_to_manager", "wrong_recipient": "confirm_recipient",
               "missing_cc": "add_cc_and_resend",
               "attachment_required": "check_attachment_and_resend",
               "revision_required": "revise_and_resubmit", "approval_required": "request_manager_review",
               "needs_information": "provide_missing_information"}


def work(state, mission):
    return state.setdefault("workflows", {}).setdefault(mission["id"], {
        "versions": [], "reviews": [], "deliveries": [], "report": None,
    })


def version(w):
    return w["versions"][-1] if w["versions"] else None


def latest_review(w):
    v = version(w)
    return next((r for r in reversed(w["reviews"]) if v and r["version"] == v["version"]), None)


def approved(w, rules):
    r = latest_review(w)
    return not rules["approval_required"] or bool(r and r["status"] == "approved")


def delivery(w):
    v = version(w)
    return next((d for d in reversed(w["deliveries"]) if v and d["version"] == v["version"]), None)


def received(w, rules):
    d = delivery(w)
    return bool(d and approved(w, rules) and d["status"] == "accepted"
                and d["recipient"] in rules["recipients"])


def complete(w, rules):
    if not rules.get("report_required", True):
        return received(w, rules)
    d = delivery(w)
    r = w["report"]
    return bool(received(w, rules) and r and r["delivery_id"] == d["id"] and r["version"] == d["version"])


def public(state, mission, people):
    w = work(state, mission)
    rules = mission["workflow"]
    v, r, d = version(w), latest_review(w), delivery(w)
    phase = "draft" if v else "not_started"
    if r:
        phase = {"approved": "approved", "needs_revision": "revision_required", "uncertain": "needs_information",
                 "error": "review_error"}[r["status"]]
    if d:
        phase = d["status"]
        if phase == "approval_required" and approved(w, rules):
            phase = "approved"
    if complete(w, rules):
        phase = "completed"
    active = bool(state["character"] and state["day"] in state["seen_days"]
                  and not state["complete"] and not state["day_finished"])
    done = complete(w, rules)
    allowed = []
    if active:
        if done:
            allowed = ["next"]
        else:
            allowed = ["save_work"]
            if v:
                allowed += ["send"]
                if rules["approval_required"]:
                    allowed += ["request_review"]
            if d and d["status"] == "error":
                allowed += ["retry_delivery"]
            if received(w, rules):
                allowed += ["report_sent"]
    return {"mission_id": mission["id"], "phase": phase, "current": v, "review": r,
            "approved_version": v["version"] if v and approved(w, rules) else None,
            "approval_required": rules["approval_required"], "report_required": rules.get("report_required", True),
            "reviewer": people[rules["reviewer"]],
            "delivery": d, "report": w["report"], "allowed_actions": allowed,
            "versions": w["versions"], "reviews": w["reviews"], "deliveries": w["deliveries"]}


def check_version(w, payload):
    v = version(w)
    current = v["version"] if v else 0
    if type(payload.get("work_version")) is not int or payload["work_version"] != current:
        raise GameError("결과물 버전이 바뀌었어요. 현재 내용을 확인한 뒤 다시 시도해 주세요.", 409)
    return v


def validate_cc(payload, recipient, people):
    cc = payload.get("cc", [])
    if (not isinstance(cc, list) or len(cc) > len(people)
            or any(not isinstance(peer, str) or peer not in people for peer in cc)):
        raise GameError("주소록에서 참조할 사람을 선택해 주세요.")
    if recipient in cc:
        raise GameError("받는 사람은 참조에 중복으로 넣을 수 없어요.")
    return sorted(set(cc))


def work_file(mission, file_id):
    return next((file for file in mission.get("files", []) if file["id"] == file_id), None)


def backend():
    return import_string(settings.OFFICE_WORKFLOW_AI_BACKEND)()


def evaluate(method, context):
    try:
        result = getattr(backend(), method)(copy.deepcopy(context))
        statuses = {"approved", "needs_revision", "uncertain"} if method == "review" else set(STATUS_NEXT)
        if not isinstance(result, dict) or result.get("status") not in statuses:
            raise ValueError("Invalid workflow status")
        if not isinstance(result.get("reply"), str) or not result["reply"].strip() or len(result["reply"]) > 6000:
            raise ValueError("Invalid workflow reply")
        return result
    except Exception as exc:
        logger.warning("Workflow AI %s failed (%s)", method, type(exc).__name__)
        return {"status": "error", "reply": "응답을 받지 못했어요. 저장된 내용을 유지했으니 다시 요청해 주세요."}


def context(mission, people, v, identity, recipient, w):
    rules = mission["workflow"]
    deadline = mission.get("deadline")
    instruction = mission["prompt"]
    if deadline:
        milestone = "팀장 검토 요청" if deadline["milestone"] == "request_review" else "부서 최종 전달"
        instruction += f"\n마감: {deadline['time']}까지 {milestone}. 퇴근은 18:00."
    attachment = work_file(mission, v.get("attachment_id"))
    return {"mission_id": mission["id"], "instruction": instruction,
            "delivery_purpose": rules.get("delivery_purpose", "share"),
            "recipient": {k: people[recipient][k] for k in ("id", "name")},
            "expected_recipients": [{k: people[p][k] for k in ("id", "name")} for p in rules["recipients"]],
            "submission": {"id": identity, "version": str(v["version"]), "subject": v["subject"],
                           "body": v["body"], "artifact_text": attachment["body"] if attachment else ""},
            "approval": {"required": rules["approval_required"],
                         "status": "approved" if approved(w, rules) else "pending",
                         "approved_version": str(v["version"]) if approved(w, rules) else ""},
            "requirements": [{"id": r["id"], "description": r["description"]} for r in rules["requirements"]],
            "keyword_groups": [group.split("|") for group in mission["must"]]}


def message(state, mission, sender, text, reply, kind, *, at, **fields):
    entry = {"mission_id": mission["id"], "sender": copy.deepcopy(sender), "text": text,
             "reply": reply, "kind": kind, "at": at, **fields}
    state.setdefault("messenger", []).append(entry)


def handle(state, mission, payload, people, *, at, error_at=None, evaluate_fn=None, cover_message=None):
    evaluate_work = evaluate_fn or evaluate
    error_at = error_at or at
    name = payload["action"]
    w, rules = work(state, mission), mission["workflow"]
    if complete(w, rules):
        raise GameError("보고를 완료한 결과물입니다. 다음 업무로 진행해 주세요.", 409)
    v = check_version(w, payload)
    if name == "save_work":
        subject = clean_text(payload.get("subject"), 100, "제목")
        body = clean_text(payload.get("body"), 4000, "결과물 내용")
        if len(body) < 8:
            raise GameError("결과물을 8자 이상 작성해 주세요.")
        attachment_id = payload.get("attachment_id")
        if attachment_id is not None and not work_file(mission, attachment_id):
            raise GameError("자료함에서 이 업무의 파일을 선택해 주세요.")
        if not v or (v["subject"], v["body"], v.get("attachment_id")) != (subject, body, attachment_id):
            w["versions"].append({"version": len(w["versions"]) + 1, "subject": subject, "body": body,
                                  "attachment_id": attachment_id, "at": at})
        return {}
    if not v:
        raise GameError("먼저 결과물을 저장해 주세요.", 409)
    if name == "request_review":
        existing = latest_review(w)
        if existing and existing["status"] != "error":
            return {}
        record = {"id": "review-" + uuid4().hex, "version": v["version"], "at": at}
        c = context(mission, people, v, record["id"], rules["reviewer"], w)
        # 검토는 승인 전에도 요청할 수 있습니다. 최종 전달의 승인 조건을 적용하지 않습니다.
        c["delivery_recipients"] = c["expected_recipients"]
        c["expected_recipients"] = [c["recipient"]]
        c["approval"] = {"required": False, "status": "not_required", "approved_version": ""}
        if rules.get("check_attachment_at_review") and v.get("attachment_id") != rules.get("required_attachment"):
            result = {"status": "needs_revision", "reply": rules["attachment_hint"]}
        else:
            result = evaluate_work("review", c)
        record.update(status=result["status"], reply=result["reply"],
                      at=error_at if result["status"] == "error" else at)
        w["reviews"].append(record)
        message(state, mission, people[rules["reviewer"]], "결과물 검토 요청", record["reply"], "review",
                at=record["at"], version=v["version"], status=record["status"], review_id=record["id"],
                read=record["status"] == "error")
        return {"operation_error": record["reply"]} if record["status"] == "error" else {}
    if name == "report_sent":
        if not received(w, rules):
            raise GameError("현재 버전의 승인과 부서 정상 수신을 먼저 확인해 주세요.", 409)
        d = delivery(w)
        w["report"] = {"version": v["version"], "delivery_id": d["id"], "at": at}
        for item in state["mail"]:
            if item["id"] == d["id"]:
                item["reported"] = True
        message(state, mission, people[rules["reviewer"]], "유관부서 정상 수신·노티 완료 보고",
                "현재 승인 버전의 정상 수신과 완료 보고를 확인했어요.", "report",
                at=at, version=v["version"], delivery_id=d["id"], status="completed")
        return {}
    if name not in ("send", "retry_delivery"):
        raise GameError("알 수 없는 업무 행동입니다.")
    if name == "retry_delivery":
        record = next((d for d in w["deliveries"] if d["id"] == payload.get("delivery_id")), None)
        if not record or record["version"] != v["version"]:
            raise GameError("이전 발송 건은 현재 버전에서 재시도할 수 없어요.", 409)
        if record["status"] != "error":
            return {}
    else:
        recipient = payload.get("recipient")
        if not isinstance(recipient, str) or recipient not in people:
            raise GameError("주소록에서 수신인을 선택해 주세요.")
        cc = validate_cc(payload, recipient, people)
        request_id = payload.get("request_id")
        if not isinstance(request_id, str) or not 8 <= len(request_id) <= 100:
            raise GameError("발송 요청 ID가 필요합니다.")
        existing = next((d for d in w["deliveries"] if d["request_id"] == request_id), None)
        if existing:
            if (existing["recipient"], existing["version"], existing.get("cc", [])) != (recipient, v["version"], cc):
                raise GameError("이미 사용한 발송 요청 ID입니다.", 409)
            return {"sent_id": existing["id"]}
        record = {"id": "delivery-" + uuid4().hex, "request_id": request_id, "version": v["version"],
                  "recipient": recipient, "cc": cc, "at": at, "status": "pending",
                  "dispatch_status": "recorded", "feedback_status": "pending"}
        w["deliveries"].append(record)
        mail_content = cover_message or {"subject": v["subject"], "body": v["body"]}
        state["mail"].append({"id": record["id"], "kind": "sent", "purpose": "delivery", "folder": "sent",
                              "from": "me", "to": recipient, "cc": cc, **mail_content,
                              "attachment": work_file(mission, v.get("attachment_id")),
                              "mission_id": mission["id"], "day": state["day"], "work_version": v["version"],
                              "at": at, "read": True, "success": False,
                              "assisted": any(q["mission_id"] == mission["id"] for q in state["questions"])})
    c = context(mission, people, v, record["id"], record["recipient"], w)
    missing_cc = set(rules.get("required_cc", [])) - set(record.get("cc", []))
    required_file = rules.get("required_attachment")
    valid_delivery = record["recipient"] in rules["recipients"] and approved(w, rules)
    if missing_cc and valid_delivery:
        names = ", ".join(people[peer]["name"] for peer in sorted(missing_cc))
        result = {"status": "missing_cc", "reply": f"참조에 {names}도 넣어서 다시 보내 주세요."}
    elif valid_delivery and required_file and v.get("attachment_id") != required_file:
        hint = rules.get("attachment_hint", "자료함에서 업무 지시에 맞는 파일을 찾아 주세요.")
        issue = "첨부파일이 빠졌어요." if not v.get("attachment_id") else "첨부파일에 요청한 수정 사항이 보이지 않아요."
        result = {"status": "attachment_required", "reply": f"{issue} {hint}"}
    else:
        result = evaluate_work("recipient", c)
    # 수신자·승인은 모델에 맡기지 않고 서버 기록으로 확인합니다.
    status = result["status"]
    if status != "error":
        if record["recipient"] not in rules["recipients"]:
            status = "wrong_recipient"
            result["reply"] = "이 업무의 수신 부서가 아닙니다. 전달 대상을 확인한 뒤 다시 보내 주세요."
        elif not approved(w, rules):
            status = "approval_required"
            result["reply"] = "현재 결과물 버전의 팀장 승인을 확인할 수 없어요. 검토를 요청한 뒤 다시 보내 주세요."
    if status == "accepted" and not rules.get("report_required", True):
        result["reply"] = "메일 잘 받았어요. 다음 업무를 진행해 주세요."
    record.update(status=status, reply=result["reply"], next_action=STATUS_NEXT.get(status, "retry_delivery"),
                  feedback_status="error" if status == "error" else "received")
    if name == "send" and status == "error":
        record["at"] = error_at
    for item in state["mail"]:
        if item["id"] == record["id"]:
            item.update(success=status == "accepted", delivery_status=status, feedback=record["reply"])
            if name == "send":
                item["at"] = record["at"]
    if status == "error":
        return {"operation_error": record["reply"], "sent_id": record["id"]}
    key = "recipient-feedback:" + hashlib.sha256(f"{mission['id']}:{record['id']}:{v['version']}:{record['recipient']}".encode()).hexdigest()[:24]
    record["event_key"] = key
    if not any(m.get("event_key") == key for m in state.get("messenger", [])):
        message(state, mission, people[record["recipient"]], "결과물 전달",
                record["reply"], "recipient_feedback", at=at, event_key=key, delivery_id=record["id"],
                submission_id=record["id"], version=v["version"], status=status, next_action=record["next_action"],
                read=False)
    return {"sent_id": record["id"]}
