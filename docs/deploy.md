# 배포 안내 (Render)

`main` 브랜치를 Render에 배포합니다. `main`에 머지될 때마다 자동으로 다시 배포됩니다.
배포 설정은 저장소 루트의 `render.yaml`에 있습니다.

## 1. 구성

```
브라우저 ──HTTPS──▶ Render 웹 서비스 (무료)
                     gunicorn 워커 1 × 스레드 8, timeout 150초
                     └ Django + WhiteNoise(CSS·JS)
                         ├─▶ Render Postgres (무료) : 게임 진행 기록(Django 세션)
                         └─▶ AI API (OpenAI 또는 GMS)
```

| 구분 | 내용 |
|---|---|
| 배포 브랜치 | `main` (`develop → main` PR로만 반영) |
| 지역 | Singapore |
| DB | `DATABASE_URL`이 있으면 Postgres, 없으면 SQLite (`SQLITE_PATH`) |
| 정적 파일 | 빌드 때 `collectstatic`, WhiteNoise가 내보냄 |
| 배포 환경 판단 | Render가 넣는 `RENDER=true` (로컬·테스트에서는 배포 전용 설정이 꺼짐) |

## 2. 처음 배포하기

1. Render에 가입하고 GitHub 저장소 접근을 허용합니다. 조직 저장소라 조직 소유자의 승인이 필요할 수 있습니다.
2. Render 대시보드에서 **New → Blueprint**를 고르고 이 저장소를 선택합니다. `render.yaml`을 읽어 웹 서비스와 Postgres를 함께 만듭니다.
3. 화면에서 AI 설정 3개를 입력합니다 (아래 표). 나머지는 자동으로 채워집니다.
4. 생성 후 첫 배포 로그에서 `collectstatic`, `migrate`, gunicorn 시작까지 성공했는지 확인합니다.
5. 아래 **4. 배포 후 확인**을 진행합니다.

## 3. 환경변수

| 이름 | 값 | 입력 방법 |
|---|---|---|
| `SECRET_KEY` | 긴 무작위 값 | 자동 생성. 배포 환경에 없으면 서버가 시작되지 않음 |
| `DEBUG` | `False` | 자동 |
| `DATABASE_URL` | Render Postgres 주소 | 자동 연결 |
| `PYTHON_VERSION` | `3.12.10` | 자동 |
| `AI_API_KEY` | AI 키 | **직접 입력** |
| `AI_BASE_URL` | `https://api.openai.com/v1` 또는 `https://gms.ssafy.io/gmsapi/api.openai.com/v1` | **직접 입력**. 이 두 주소만 허용됨 (`experience/ai/client.py`) |
| `AI_MODEL` | 예: `gpt-4.1-mini` | **직접 입력** |
| `AI_LIMIT_PER_SESSION_HOUR` | 기본 `60` | 바꿀 때만 입력 |
| `AI_LIMIT_GLOBAL_HOUR` | 기본 `200` | 바꿀 때만 입력 |
| `AI_LIMIT_GLOBAL_DAY` | 기본 `1500` | 바꿀 때만 입력 |
| `CSRF_TRUSTED_ORIGINS` | 다른 도메인을 붙일 때만 | Render 주소는 자동 추가 |

키는 저장소나 화면·스크린샷에 남기지 않습니다. 로컬 `.env`의 `SECRET_KEY`를 운영에 재사용하지 않습니다.

## 4. 배포 후 확인

배포 주소에서 **로그아웃 상태의 새 브라우저(시크릿 창)** 로 확인합니다.

- [ ] `/`에 접속하면 `/home/` 시작 화면이 열리고 CSS·도트 그림이 정상으로 보인다
- [ ] 게임 시작 → 캐릭터 선택이 된다 (POST가 403으로 막히지 않음)
- [ ] 출근 이야기 → 받은편지함에 업무 3개가 온다
- [ ] AI 선배 상담에 실제 AI 답변이 온다
- [ ] 팀장에게 검토 요청 → 회신이 온다
- [ ] 새로고침해도 진행이 유지된다
- [ ] Render에서 **Manual Deploy → Restart service** 후에도 진행이 유지된다 (Postgres 저장 확인)
- [ ] 시크릿 창을 새로 열면 처음부터 시작한다

## 5. 무료 플랜의 잠들기 대비

무료 웹 서비스는 15분 동안 접속이 없으면 잠들고, 다음 첫 접속에 30초~1분이 걸립니다.

- **외부 핑**: UptimeRobot과 cron-job.org 두 곳에서 `https://<배포 주소>/home/`을 10분 이하 간격으로 호출하게 걸어 둡니다. 한쪽이 멈춰도 다른 쪽이 깨웁니다.
- **다운 알림**: UptimeRobot 알림을 팀원 2명 이상의 이메일로 받습니다.
- **월 750시간**: 무료 인스턴스 시간은 계정 전체에서 나눠 씁니다. 이 서비스 하나를 한 달 내내 켜 두면 744시간이므로, 같은 계정에 다른 무료 서비스를 두지 않습니다.
- **시연 전**: 발표·시연 30분 전에 직접 접속해 AI 응답까지 한 번 확인합니다.
- **무료 Postgres**는 생성 후 약 30일 뒤 만료됩니다. 그 이후에도 운영하려면 만료 전에 6장의 방법으로 옮깁니다.

## 6. AI 비용 보호

1. **서버 제한** (`experience/services/ai_limit.py`): AI를 부르는 행동(`ask`, `chat`, `send_mail`, `request_review`, `send`, `retry_delivery`)만 셉니다. 한도를 넘으면 AI를 부르지 않고 429와 "잠시 후 다시 시도해 주세요"를 돌려줍니다.

   | 범위 | 기본값 |
   |---|---|
   | 브라우저 하나, 1시간 | 60회 |
   | 서버 전체, 1시간 | 200회 |
   | 서버 전체, 하루(한국 시간) | 1,500회 |

   횟수는 서버 메모리에 세므로 서버가 다시 시작되면 초기화됩니다. 값은 Render 환경변수로 코드 수정 없이 바꿉니다.
2. **공급자 사용 한도 (필수)**: AI 공급자 콘솔에서 월 사용 한도를 걸어 둡니다. 서버 제한은 1차 방어이고, 최종 상한은 이 설정입니다.

## 7. B안: SQLite + 영구 디스크로 바꾸기

무료 플랜이 불안정할 때(첫 접속 지연이 계속되거나, 메모리 부족으로 재시작되는 경우) 같은 서비스를 유료로 올리고 SQLite를 영구 디스크에 둡니다. **코드는 바꾸지 않습니다.**

1. 웹 서비스의 Instance Type을 **Starter**로 올립니다 (영구 디스크는 유료 인스턴스에서만 가능).
2. **Disks**에서 디스크를 추가합니다: Mount Path `/var/data`, 크기 1GB.
3. 환경변수 `SQLITE_PATH=/var/data/db.sqlite3`를 추가합니다.
4. 기존 진행 기록을 옮기려면 `DATABASE_URL`을 지우기 **전에** Render Shell에서 실행합니다.
   ```bash
   python manage.py dumpdata sessions.session -o /var/data/sessions.json   # 아직 Postgres에 연결된 상태
   ```
5. 환경변수 `DATABASE_URL`을 삭제하고 다시 배포합니다. 시작할 때 `migrate`가 SQLite 테이블을 만듭니다.
6. 4번을 했다면 Render Shell에서 기록을 넣습니다.
   ```bash
   python manage.py loaddata /var/data/sessions.json
   ```

- **같은 서비스·같은 주소·같은 `SECRET_KEY`** 를 유지해야 브라우저가 기존 기록을 찾습니다. 새 서비스를 만들면 주소가 바뀌어 기존 기록에 접근할 수 없습니다.
- 제출 전에 바꾸면 옮길 기록이 없으니 4·6번은 건너뜁니다.
- 디스크를 붙이면 재배포할 때 몇십 초 동안 접속이 끊깁니다.

## 8. 문제 해결

| 증상 | 원인과 확인 |
|---|---|
| 화면이 깨지고 CSS·JS가 404 | 빌드 로그에서 `collectstatic` 성공 여부 확인 |
| 버튼을 누르면 403 | CSRF 출처 문제. 다른 도메인으로 접속했다면 `CSRF_TRUSTED_ORIGINS`에 `https://도메인` 추가 |
| 서버가 시작되지 않고 `SECRET_KEY` 오류 | 환경변수 `SECRET_KEY` 확인 |
| AI 답변 대신 "응답을 받지 못했어요" | `AI_API_KEY`·`AI_BASE_URL`·`AI_MODEL` 확인, Render 로그의 `Mail AI ... failed` 경고 확인 |
| "AI 요청이 많아 잠시 쉬어 가야 해요" | 사용량 제한에 걸림. 6장 참고 |
| 재시작 후 기록이 사라짐 | `DATABASE_URL`이 연결되어 있는지, B안이라면 `SQLITE_PATH`가 디스크 경로인지 확인 |

## 9. 로컬에서 배포 설정 확인하기

```bash
python -m pip install -r requirements.txt
python -m pytest -q                       # AI 키 없이 실행됨 (conftest.py가 테스트 중 가짜 AI 사용)
DEBUG=False python manage.py collectstatic --noinput
DEBUG=False python manage.py runserver    # CSS가 정상으로 나오면 WhiteNoise 동작
```

- gunicorn은 Windows에서 실행되지 않습니다. gunicorn 동작과 Postgres 연결은 Render에서 확인합니다.
- `staticfiles/` 폴더가 없을 때 WhiteNoise가 "No directory at" 경고를 냅니다. `collectstatic`을 한 번 실행하면 사라지며, 동작에는 영향이 없습니다.
