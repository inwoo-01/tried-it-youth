"""
해봤음청년 Django 설정.

비밀 값과 환경별 값은 .env 파일에서 읽는다. (.env는 커밋하지 않는다)
"""

import os
from pathlib import Path

from dotenv import load_dotenv

# 프로젝트 루트 경로
BASE_DIR = Path(__file__).resolve().parent.parent

# .env 파일 읽기
load_dotenv(BASE_DIR / ".env")


# 보안 · 환경
SECRET_KEY = (
    os.getenv("SECRET_KEY") or "dev-only-insecure-key"
)  # 배포에서는 반드시 .env/환경변수로 넣는다
DEBUG = os.getenv("DEBUG", "False") == "True"
ALLOWED_HOSTS = os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")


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


# DB (개발: SQLite. 배포 DB는 배포 플랫폼이 정해지면 바꾼다)
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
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
