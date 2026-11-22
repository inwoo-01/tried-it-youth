"""
해봤음청년 Django 설정.

비밀 값과 환경별 값은 .env 파일에서 읽는다. (.env는 커밋하지 않는다)
"""

import os
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

# 프로젝트 루트 경로
BASE_DIR = Path(__file__).resolve().parent.parent

# .env 파일 읽기
load_dotenv(BASE_DIR / ".env")


# 보안 · 환경
# Render는 모든 서비스에 RENDER=true와 배포 주소(RENDER_EXTERNAL_HOSTNAME)를 넣어 줍니다.
# 로컬 개발과 테스트에서는 아래 배포 전용 설정이 켜지지 않습니다.
ON_RENDER = os.getenv("RENDER") == "true"
DEBUG = os.getenv("DEBUG", "False") == "True"

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    if ON_RENDER:
        raise ImproperlyConfigured("배포 환경에는 SECRET_KEY 환경변수가 필요합니다.")
    SECRET_KEY = "dev-only-insecure-key"  # 로컬 개발·테스트 전용


def env_list(name, default=""):
    """쉼표로 구분한 환경변수를 목록으로 읽습니다. 빈 값과 공백은 버립니다."""
    return [value.strip() for value in os.getenv(name, default).split(",") if value.strip()]


ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
RENDER_EXTERNAL_HOSTNAME = os.getenv("RENDER_EXTERNAL_HOSTNAME")
if RENDER_EXTERNAL_HOSTNAME:
    ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)
    CSRF_TRUSTED_ORIGINS.append(f"https://{RENDER_EXTERNAL_HOSTNAME}")

if ON_RENDER:
    # Render 앞단이 HTTPS를 처리하고 Django에는 HTTP로 넘깁니다. 이 헤더로 원래 HTTPS 요청임을 알립니다.
    # 없으면 HTTPS 화면의 모든 POST가 CSRF 출처 불일치(403)로 막힙니다.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    # 세션·CSRF 쿠키를 HTTPS 연결에서만 보냅니다.
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True


# 앱
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # 해봤음청년
    "experience",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # DEBUG=False(배포)에서도 CSS·JS를 내보냅니다. SecurityMiddleware 바로 다음에 둡니다.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],  # 공통 템플릿 폴더
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"


# DB (게임 진행 기록은 Django 세션 테이블에 저장됩니다)
# - DATABASE_URL이 있으면 그 DB를 씁니다. Render 무료 배포에서는 Render Postgres 주소가 들어옵니다.
# - 없으면 SQLite 파일을 씁니다. 경로는 SQLITE_PATH(예: 영구 디스크 /var/data/db.sqlite3), 기본은 프로젝트 루트입니다.
DATABASE_URL = os.getenv("DATABASE_URL")
if DATABASE_URL:
    DATABASES = {"default": dj_database_url.parse(DATABASE_URL, conn_max_age=60, conn_health_checks=True)}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": os.getenv("SQLITE_PATH") or BASE_DIR / "db.sqlite3",
            # 여러 요청이 동시에 세션을 저장할 때 잠금을 기다리는 시간(초)
            "OPTIONS": {"timeout": 20},
        }
    }


# 비밀번호 검증
AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"
    },
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]


# 언어 · 시간
LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = True
USE_TZ = True


# 정적 파일 (CSS, JS)
STATIC_URL = "static/"
STATICFILES_DIRS = [BASE_DIR / "static"]  # 공통 static 폴더
STATIC_ROOT = BASE_DIR / "staticfiles"  # 배포 때 collectstatic이 모으는 곳
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    # WhiteNoise가 collectstatic으로 모은 파일을 압축해 내보냅니다.
    # 파일명에 해시를 붙이는 방식(Manifest)은 쓰지 않습니다. 템플릿이 ?v=로 캐시를 갱신하고,
    # 테스트·로컬 실행에 collectstatic이 필요 없게 하기 위해서입니다.
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}


# 로그: 배포 서버에서는 표준 출력으로 내보내 Render 로그 화면에서 봅니다.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": os.getenv("LOG_LEVEL", "INFO")},
}


DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# 해봤음청년 전용 설정
SCENARIOS_DIR = BASE_DIR / "scenarios"  # 체험 콘텐츠 폴더

# 업무 검토·부서 회신은 실제 AI가 기본입니다. 필요할 때 환경변수로 시연 모드를 선택합니다.
OFFICE_WORKFLOW_AI_BACKEND = os.getenv(
    "OFFICE_WORKFLOW_AI_BACKEND", "experience.services.workflow_ai.ModelWorkflowAI"
)
OFFICE_MAIL_AI_BACKEND = os.getenv(
    "OFFICE_MAIL_AI_BACKEND", "experience.services.mail_ai.ModelMailAI"
)

# 공개 배포에서 AI 호출 횟수를 시간당 제한합니다(AI 비용 보호). 0이면 제한하지 않습니다. 횟수는 서버 메모리에 세므로 gunicorn 워커 1개 기준입니다.
AI_LIMIT_PER_SESSION_HOUR = int(os.getenv("AI_LIMIT_PER_SESSION_HOUR", "60"))  # 브라우저 하나, 1시간
AI_LIMIT_GLOBAL_HOUR = int(os.getenv("AI_LIMIT_GLOBAL_HOUR", "200"))  # 서버 전체, 1시간
AI_LIMIT_GLOBAL_DAY = int(os.getenv("AI_LIMIT_GLOBAL_DAY", "1500"))  # 서버 전체, 하루(한국 시간)
