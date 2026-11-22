"""클릭형 회사어 RPG의 HTTP 입구(View).

GET /            : 서버가 HTML 템플릿을 브라우저로 보냅니다.
GET /office/api/state/ : 브라우저가 현재 미션과 내 기록을 다시 받아옵니다.
POST /office/api/action/: NPC 질문, 제출, UNDO 등 행동을 기록합니다.

핵심: View는 HTTP와 JSON 처리만 담당하고 게임 규칙은 services/에 위임합니다.
"""

import json

from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from experience.services.office_game import GameError, apply_action, load_state, public_snapshot


@ensure_csrf_cookie  # 기존 static/js/api.js가 CSRF 쿠키를 읽을 수 있게 합니다.
@require_GET
def office_page(request):
    # 프론트는 Django 템플릿을 이용합니다. 별도의 React/프론트 서버는 없습니다.
    # 이 페이지가 열릴 때 익명 Django 세션도 확보합니다.
    load_state(request)
    return render(request, "experience/office_rpg.html")


@require_GET
def office_state(request):
    # '새로고침 후 복원'은 화면에서 저장한 값이 아니라 서버 세션에서 조회합니다.
    return JsonResponse(public_snapshot(load_state(request)))


@require_POST
def office_action(request):
    # 브라우저에서 JSON을 보냈는지 검사합니다. CSRF는 Django 미들웨어가 검증합니다.
    if not request.content_type.startswith("application/json"):
        return JsonResponse({"error": "JSON 요청만 허용됩니다."}, status=415)
    if len(request.body) > 10000:
        return JsonResponse({"error": "요청 크기가 너무 큽니다."}, status=413)
    try:
        payload = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"error": "올바른 JSON이 아닙니다."}, status=400)

    try:
        # 실제 업무 규칙과 데이터 검증은 Service가 담당합니다.
        answer = apply_action(request, payload)
    except GameError as exc:
        return JsonResponse({"error": str(exc)}, status=exc.status)
    return JsonResponse(answer)

