"""메일 게임의 AI 교체 지점. 현재 구현은 첨부 HTML과 같은 규칙 기반 시연입니다.

AI 담당자는 같은 coach(context), reply(context) 메서드를 구현한 클래스를 만들고
settings.OFFICE_MAIL_AI_BACKEND에 dotted path를 지정할 수 있습니다.
진행·보상·기록 저장은 office_mail.py의 책임입니다. 상세 계약은 docs/mail-game.md 참고.
"""

import re


def normalize(text):
    return re.sub(r"\s+", "", text.lower())


class DemoMailAI:
    mode = "demo"
    label = "규칙 기반 시연 · 실제 AI 미연결"

    def coach(self, context):
        question = context["question"]
        normalized = normalize(question)
        mission = context["mission"]
        terms = context["terms"]
        for term in sorted(terms, key=len, reverse=True):
            if normalize(term) in normalized:
                return {
                    "reply": f"「{term}」은(는) {terms[term]}\n\n지금 메일에서 누구에게, 언제, 어떤 순서로 쓰였는지도 살펴보세요.",
                    "learned_terms": [term],
                }
        if re.search(r"우선|급한|먼저|순서", normalized):
            reply = "오늘 업무 3개의 마감 시각과 검토·승인·전달 순서를 함께 비교해 보세요. 어떤 일을 먼저 할지는 직접 판단해 보는 연습이에요."
        elif re.search(r"몇시|마감|기한|언제|시간", normalized):
            deadline = mission.get("deadline")
            if deadline:
                milestone = "팀장 검토 요청" if deadline["milestone"] == "request_review" else "부서 최종 전달"
                reply = f"이번 업무는 {deadline['time']}까지 {milestone}하는 것이 마감 기준이에요. 퇴근은 18:00이며 업무별 마감과 구별해 보세요."
            else:
                reply = "메시지에 정확한 시각이 없다면 담당자에게 확인해 보세요."
        elif re.search(r"누구|어디|담당|부서|보고", normalized):
            reply = f"지금 업무에서 연결되는 사람은 {context['recipient']['name']}예요. 왜 이 상대에게 확인해야 하는지 메일을 다시 읽어볼까요?"
        elif re.search(r"정답|답|뭐라고|대신|어떻게말|써줘", normalized):
            reply = "답장 전체를 대신 쓰기보다 ① 현재 상태 ② 확인할 조건 ③ 전달할 내용을 차례로 구분해 보세요."
        elif re.search(r"어려|모르|헷갈|힌트|이해", normalized):
            reply = f"그럴 수 있어요. 이번 메시지의 「{mission['terms'][0]}」부터 살펴볼까요? 단어를 직접 질문해 주세요."
        else:
            reply = "준비된 회사어 자료로는 정확히 답하기 어려워요. 표현을 구체적으로 물어보거나 해당 직원에게 직접 확인해 보세요."
        return {"reply": reply, "learned_terms": []}

    def reply(self, context):
        # HTML의 동의어 묶음 검색을 서버로 이동했습니다. 의미 평가 모델이 아닙니다.
        text = normalize(context["mail"]["body"])
        groups = context["mission"]["must"]
        understood = all(any(normalize(word) in text for word in group.split("|")) for group in groups)
        person = context["recipient"]
        if understood:
            reply = (
                "좋습니다. 보고할 상태가 정확하게 전달됐네요. 앞으로도 이렇게 알려주세요."
                if person["id"] == "director"
                else "전달받은 내용을 정확히 이해했네요. 잘 확인했습니다."
            )
        else:
            reply = context["mission"]["mistake"]
        return {"reply": reply, "understood": understood}
