"""공개 배포에서 AI 호출 횟수를 제한합니다(AI 비용 보호).

- AI를 부를 수 있는 행동만 셉니다.
- 브라우저(세션)마다 1시간 단위, 서버 전체로 1시간 단위와 하루(한국 시간 자정 기준) 단위로 셉니다.
- 횟수는 Django 기본 캐시(서버 메모리)에 둡니다. gunicorn 워커 1개 기준이며 서버가 다시 시작되면 초기화됩니다.
  최종 비용 상한은 AI 공급자 콘솔의 사용 한도로 정합니다.
"""

import time

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

# AI를 부를 수 있는 메일 게임 행동
AI_ACTIONS = frozenset({"ask", "chat", "send_mail", "request_review", "send", "retry_delivery"})
HOUR = 3600
DAY = 86400


def _within(key, limit, ttl):
    """이 구간의 횟수를 1 늘리고, 제한 안이면 True를 돌려줍니다. limit이 0 이하면 제한하지 않습니다."""
    if limit <= 0:
        return True
    bucket = f"ai-limit:{key}"
    cache.add(bucket, 0, timeout=ttl)
    try:
        count = cache.incr(bucket)
    except ValueError:  # 구간이 바뀌는 순간 키가 만료된 경우
        cache.set(bucket, 1, timeout=ttl)
        count = 1
    return count <= limit


def allow(request, action):
    if action not in AI_ACTIONS:
        return True
    session = request.session.session_key or "anonymous"
    hour = int(time.time() // HOUR)
    day = timezone.localdate().isoformat()
    return (_within(f"session:{session}:{hour}", settings.AI_LIMIT_PER_SESSION_HOUR, HOUR + 60)
            and _within(f"global:{hour}", settings.AI_LIMIT_GLOBAL_HOUR, HOUR + 60)
            and _within(f"global-day:{day}", settings.AI_LIMIT_GLOBAL_DAY, DAY + 3600))
