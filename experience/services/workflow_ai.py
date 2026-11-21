"""웹 업무 검토 어댑터. 독립 simulation.review_work 실행기와 상태를 공유하지 않습니다."""

from experience.ai.recipient_feedback import NEXT, RecipientFeedbackAgent
from experience.services.mail_ai import normalize


class DemoWorkflowAI:
    mode = "demo"
    label = "업무 검토 시연 · 키워드 기준"

    def review(self, context):
        body = normalize(context["submission"]["body"])
        groups = context["keyword_groups"]
        passed = all(any(normalize(word) in body for word in group) for group in groups)
        return {"status": "approved" if passed else "needs_revision",
                "reply": "현재 버전을 승인합니다. 전달 대상을 확인해 발송해 주세요." if passed
                else "지시에서 요구한 내용이 빠져 있어요. 업무 조건과 처리 순서를 확인해 결과물을 보완해 주세요."}

    def recipient(self, context):
        if context["recipient"]["id"] not in [p["id"] for p in context["expected_recipients"]]:
            status, reply = "wrong_recipient", "수신 부서를 다시 확인해 주세요."
        elif context["approval"]["required"] and (context["approval"]["status"] != "approved"
                or context["approval"]["approved_version"] != context["submission"]["version"]):
            status, reply = "approval_required", "현재 버전의 팀장 승인이 필요합니다."
        else:
            reviewed = self.review(context)
            status = "accepted" if reviewed["status"] == "approved" else "revision_required"
            reply = "결과물을 정상 수신했습니다. 팀장에게 노티 완료를 보고해 주세요." if status == "accepted" else reviewed["reply"]
        return {"status": status, "reply": reply, "next_action": NEXT[status]}


class ModelWorkflowAI:
    mode = "model"
    label = "AI 업무 검토 · 서버 승인 기록 확인"

    def review(self, context):
        result = RecipientFeedbackAgent().reply({**context, "stage": "manager_review"})
        if result["status"] == "accepted":
            recipients = " · ".join(p["name"] for p in context.get("delivery_recipients", context["expected_recipients"]))
            result["reply"] = f"현재 버전을 승인했습니다. 이제 {recipients}에게 이 버전을 전달해 주세요."
        return {**result, "status": {"accepted": "approved", "revision_required": "needs_revision"}.get(result["status"], "uncertain")}

    def recipient(self, context):
        return RecipientFeedbackAgent().reply(context)
