"""새 문해메일 API. 기존 office_rpg.py와 API는 그대로 둡니다."""

import json

from django.http import JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from experience.services import ai_limit, office_mail
from experience.services.office_game import GameError


@ensure_csrf_cookie
@require_GET
def mail_state(request):
    response = JsonResponse(office_mail.snapshot(office_mail.load_state(request)))
    response["Cache-Control"] = "no-store"
    return office_mail.keep_session(request, response)


@require_POST
def mail_action(request):
    if request.content_type != "application/json":
        return JsonResponse({"error": "JSON 요청만 허용됩니다."}, status=415)
    if len(request.body) > 16000:
        return JsonResponse({"error": "요청 크기가 너무 큽니다."}, status=413)
    try:
        payload = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return JsonResponse({"error": "올바른 JSON이 아닙니다."}, status=400)
    if not ai_limit.allow(request, payload.get("action") if isinstance(payload, dict) else None):
        return JsonResponse({"error": "AI 요청이 많아 잠시 쉬어 가야 해요. 잠시 후 다시 시도해 주세요."}, status=429)
    try:
        result = office_mail.apply_action(request, payload)
    except GameError as exc:
        return JsonResponse({"error": str(exc)}, status=exc.status)
    response = JsonResponse(result)
    response["Cache-Control"] = "no-store"
    return office_mail.keep_session(request, response)
