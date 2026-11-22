# Render 배포 설정 — `chore/deploy`

`main`(`9ef2ca3`, develop과 같은 상태)에서 만든 브랜치입니다. 게임 규칙·화면·데이터 형식은 바꾸지 않았습니다.
배포 절차와 확인 방법은 [배포 안내](../deploy.md)에 정리했습니다.

## 바뀐 점

| 항목 | 내용 |
|---|---|
| 배포 구성 | Render 무료 웹 서비스 + 무료 Postgres, `main` 자동 배포 (`render.yaml`) |
| 정적 파일 | `DEBUG=False`에서도 CSS·JS가 나오도록 WhiteNoise 추가. 빌드 때 `collectstatic` |
| HTTPS·CSRF | 배포 환경에서만 프록시 HTTPS 인식, 보안 쿠키. 배포 주소를 `ALLOWED_HOSTS`·`CSRF_TRUSTED_ORIGINS`에 자동 추가 |
| `SECRET_KEY` | 배포 환경에 없으면 서버가 시작되지 않음. 로컬은 지금처럼 개발용 키 |
| DB | `DATABASE_URL`이 있으면 Postgres, 없으면 SQLite(`SQLITE_PATH`). 무료안 ↔ 영구 디스크 SQLite 전환을 설정만으로 함 |
| 실행 | gunicorn gthread 워커 1 × 스레드 8, timeout 150초(긴 AI 응답 대비). 시작할 때 `migrate` |
| AI 비용 보호 | AI를 부르는 행동만 세서 브라우저당 시간당 60회, 서버 전체 시간당 200회·하루 1,500회 초과 시 429. 환경변수로 조정 |
| 테스트 | `conftest.py`: 테스트 중에만 가짜 AI(Demo 클래스) 사용, 사용량 제한 끔 → AI 키 없이 전체 테스트 통과 |
| 의존성 | gunicorn, whitenoise, dj-database-url, psycopg 추가. 쓰지 않는 numpy·pandas·python-dateutil 제거 |
| 로그 | 서버 로그를 표준 출력으로 (Render 로그 화면) |

배포 환경은 Render가 넣는 `RENDER=true`로 판단합니다. 로컬 개발과 테스트 동작은 바뀌지 않습니다.

## 바뀐 파일

| 파일 | 내용 |
|---|---|
| `render.yaml` | **신규.** 웹 서비스·Postgres·빌드/시작 명령·환경변수 |
| `config/settings.py` | 위 배포 설정, DB 선택, WhiteNoise, 로그, AI 사용량 제한 값 |
| `experience/services/ai_limit.py` | **신규.** AI 사용량 제한 |
| `experience/views/office_mail.py` | 메일 행동 처리 전에 사용량 제한 확인 (초과 시 429) |
| `conftest.py` | **신규.** 테스트 공통 설정 |
| `experience/tests/test_ai_limit.py` | **신규.** 사용량 제한 테스트 5개 |
| `pytest.ini` | `staticfiles/` 없음 경고를 테스트 출력에서 숨김 |
| `requirements.txt` | 배포 패키지 추가, 미사용 패키지 제거 |
| `.env.example`, `README.md` | 배포용 환경변수 안내, 배포 항목·폴더 구조 |
| `docs/deploy.md` | **신규.** 배포 절차·환경변수·확인·잠들기 대비·B안 전환·문제 해결 |

**팀원 확인 필요:** `requirements.txt`가 바뀌어서, 이 PR이 합쳐진 뒤에는 각자 `python -m pip install -r requirements.txt`를 한 번 실행해야 서버가 켜집니다(`whitenoise` 등).

## 확인한 것

- pytest **166 passed** (기존 161 + 사용량 제한 5). 환경변수 없이, AI 키 없이 실행
- Node 테스트 16개 통과 (josa 4, 이동 12)
- 배포 모드(`DEBUG=False`, `RENDER=true`)로 로컬 서버를 띄워 확인: 16개 항목 모두 통과
  - `SECRET_KEY`가 없으면 시작 거부, 로컬은 개발용 키
  - 배포 주소 자동 등록, HTTPS 설정은 배포 환경에서만 켜짐
  - `DATABASE_URL` → Postgres, 없으면 `SQLITE_PATH`의 SQLite
  - `collectstatic`·`migrate` 성공, 시작 화면·CSS·JS 200
  - 세션·CSRF 쿠키에 Secure 표시
  - HTTPS 프록시를 거친 POST(캐릭터 선택) 200, 모르는 사이트에서 보낸 POST 403
  - AI 행동이 한도를 넘으면 429
- `check --deploy`: 남은 경고는 HSTS(W004)와 HTTPS 리다이렉트(W008)뿐. 리다이렉트는 Render가 처리하고, HSTS는 되돌리기 어려워 켜지 않음
- **로컬에서 확인하지 못한 것**: gunicorn 실행(Windows 미지원), Postgres 실제 연결, `render.yaml` 해석. Render 배포 후 [배포 안내](../deploy.md) 4장 체크리스트로 확인합니다.

## AI 활용 내역

- 도구: Claude Code (Claude Opus 5.5)
- 요청: 저장소 전체를 읽고 배포 방법 검토 → 무료/유료·플랫폼 비교 → 선택한 안(Render 무료 + Postgres, 실패 시 영구 디스크 SQLite)으로 배포 설정 구현, 테스트와 문서 작성
- 사람이 정한 것: 배포 플랫폼과 요금제, 배포 브랜치를 `main`으로 하고 `develop → main`을 먼저 머지한 것, 배포에서는 실제 AI만 쓰고 시연 모드는 쓰지 않는 것, AI 사용량 제한 수치(B안: 60 / 200 / 1,500)
- AI가 한 것: 설정 코드·제한 코드·테스트·문서 작성, 로컬 검증 스크립트 실행. 검증 스크립트의 대조 항목 설계 실수(신뢰 출처 목록 때문에 403이 나지 않음)를 발견해 "모르는 사이트에서 보낸 POST" 확인으로 바꿈
