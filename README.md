# 해봤음청년

> 첫 출근의 낯선 회사 말, 직접 해석하고 질문해보는 학습 서비스.

해봤음청년은 사회초년생과 첫 직장 생활을 준비하는 청년이 회사 용어와 업무 지시의 의미·시간·조건·순서를 이해하고, 모호한 내용을 질문하도록 돕는 AI 회사어 학습 서비스입니다.

**2026 대한민국 청년 CAREER FAIR AI 해커톤** · 팀 썬글라스 · 성현제, 제다현, 박재원, 최인우

### ▶ 바로 해 보기: https://tried-it-youth.onrender.com

로그인 없이 브라우저에서 바로 시작합니다. 처음이라면 [2. 빠른 체험](#2-빠른-체험)을 따라 해 보세요.

---

## 목차

**서비스 소개 (사용자·심사위원)**

1. [서비스 소개](#1-서비스-소개)
2. [빠른 체험](#2-빠른-체험)
3. [화면](#3-화면)
4. [핵심 기능](#4-핵심-기능)
5. [기술적 특징](#5-기술적-특징)
6. [AI 활용](#6-ai-활용)
7. [알려진 한계](#7-알려진-한계)

**개발 안내 (팀원)**

8. [처음 시작하기](#8-처음-시작하기)
9. [배포](#9-배포)
10. [개발 구조](#10-개발-구조)
11. [브랜치 전략](#11-브랜치-전략)
12. [작업 흐름](#12-작업-흐름)
13. [이름 규칙](#13-이름-규칙)
14. [PR 규칙](#14-pr-규칙)
15. [하루 리듬](#15-하루-리듬)
16. [꼭 지킬 것](#16-꼭-지킬-것)
17. [자주 생기는 문제](#17-자주-생기는-문제)

---

## 1. 서비스 소개

**"금일 EOD까지 기획안 디벨롭해서 컨펌받고 유관부서에 노티해주세요."**

한국어인데 무슨 말인지 모르겠는 첫 출근의 메시지입니다. 해봤음청년은 가상 회사 '문해전자'에서 7일 동안 신입사원으로 일하며 이런 회사 말을 직접 해석하고, 모르면 묻고, 실제 메일로 처리해 보는 게임형 학습 서비스입니다.

정답 문장을 외우는 대신, 업무 지시 속 **용어의 뜻 · 마감 시각 · 받는 사람과 참조자 · 승인과 전달의 순서**를 스스로 판단하는 연습을 합니다.

| 단계 | 사용자가 하는 일 | 서비스가 돕는 것 |
|---|---|---|
| 읽기 | 사내 메신저로 온 업무 지시를 읽음 | 지시 속 회사어와 마감 기준 안내 |
| 질문 | 모르는 말과 조건을 AI 선배·동료에게 물음 | 검수한 회사어 사전과 업무 맥락을 근거로 설명 |
| 적용 | 받는 사람·참조(CC)·첨부·본문을 골라 메일 작성 | 실제 메일처럼 보내고 보낸편지함에 기록 |
| 피드백 | 팀장 검토와 받은 부서의 회신을 확인 | 무엇이 빠졌는지 짚어 주는 회신 (오발송·참조 누락·첨부 오류·내용 보완) |
| 다시 하기 | 보완해서 다시 보냄 | 이전 시도와 회신을 보존해 전후 비교 |
| 돌아보기 | 퇴근 정산과 성장 기록 확인 | 정시 접수·지연·미완료, 배운 회사어 기록 |

## 2. 빠른 체험

5분이면 첫 업무 하나를 끝까지 해 볼 수 있습니다.

1. https://tried-it-youth.onrender.com 에 접속해 **Space**(또는 '게임 시작')를 누릅니다.
2. **영자** 또는 **영철**을 골라 첫 출근 이야기를 봅니다.
3. 이야기가 끝나면 **사내 메신저**가 열리고, 오늘 업무 3건이 위쪽 카드로 보입니다. 카드마다 마감 시각과 조건(바로 발송·참조·첨부)이 적혀 있습니다.
4. 왼쪽 **AI 선배 상담**에서 모르는 말을 물어봅니다. 예: "금일이 무슨 뜻이에요?", "CC는 뭐예요?"
5. 업무 카드 **"받는 사람과 CC 구분하기"**를 고르고 왼쪽 **메일쓰기**에서 메일을 씁니다.
   - 받는 사람: **최 대리** · 참조(CC): **김 팀장**
   - 본문 예: "최 대리님, 신규 안내문 검토를 부탁드립니다. 검토는 최 대리님께서 해 주시면 되고, 김 팀장님은 참조로 넣었습니다."
6. 보내면 최 대리의 **"부서 정상 수신"** 회신이 오고 업무 카드에 ✅가 붙습니다. 다른 업무 카드를 골라 이어서 진행합니다.
   - 팀장 승인이 필요한 업무(DAY 2 이후)는 팀장 검토 → 승인 → 전달 → **팀장에게 완료 보고** 단계가 더해집니다.
7. **실수도 해 보세요.** 다른 사람에게 보내면 "수신처 오류", 참조를 빼면 "참조 추가"처럼 무엇이 잘못됐는지 짚어 주는 회신이 옵니다.
8. 오른쪽 위 **사무실로 돌아가기**를 누르면 지도로 나옵니다. **WASD**로 걸어 다니고, 직원이나 장소 가까이에서 **Space**로 대화합니다.
9. 업무 3개를 마치거나 18:00이 되면 **퇴근 정산**이 열리고 다음 날로 출근합니다. **J** 키로 진행·성장 기록을 언제든 볼 수 있습니다.

| 키 | 동작 |
|---|---|
| W A S D | 이동 |
| Space | 가까운 사람·장소와 상호작용, 시작 화면에서 게임 시작 |
| J (지도에서는 Tab도 가능) | 진행·성장 기록 열기/닫기 |

> 무료 서버라서 오랫동안 아무도 접속하지 않았다면 첫 화면이 뜨는 데 30초~1분이 걸릴 수 있습니다. AI 답변은 보통 수 초가 걸립니다.

## 3. 화면

| 시작 화면 | 사무실 지도 |
|---|---|
| ![시작 화면: 출근길 도트 배경과 게임 시작 버튼](docs/images/01-home.png) | ![사무실 지도: 개발팀·회의실·마케팅팀·인사총무팀·화장실·탕비실과 직원들](docs/images/02-office.png) |
| 출근길 도트 배경. Space로 시작합니다. | WASD로 걸어 다니며 직원·AI 선배와 대화합니다. |

**메일 쓰기**: 위쪽에 오늘 업무 3건과 마감, 왼쪽에 메신저·메일·AI 선배 상담. 받는 사람과 참조(CC)를 직접 고릅니다.

![메일 쓰기 화면: 받는 사람 최 대리, 참조 김 팀장을 고르고 본문을 작성한 모습](docs/images/03-mail.png)

## 4. 핵심 기능

- **7일 · 업무 21개 · 회사어 32개**: DAY 1의 금일·익일·CC 구분부터 DAY 7의 확정·미확정 정보 분리까지 날마다 난이도가 올라갑니다.
- **실제 같은 업무 흐름**: 결과물 작성 → 팀장 검토 → 승인 → 유관부서 전달 → 부서 회신 → 팀장에게 완료 보고. 업무마다 검토·참조·첨부 조건이 다릅니다.
- **AI 선배 상담**: 회사어와 업무 조건을 언제든 물어볼 수 있습니다. 답을 대신 써 주지 않고 스스로 판단하도록 돕습니다.
- **사내 메신저와 메일**: 업무 지시와 대화는 메신저로, 결과물은 메일로 보냅니다. 받는 사람·참조(CC)·자료함 첨부를 직접 고릅니다.
- **게임 시계**: 09:00 출근 · 18:00 퇴근. 행동마다 시간이 흐르고 업무별 마감이 있어, 하루 3개 업무의 순서를 직접 정합니다.
- **피드백과 다시 하기**: 오발송·참조 누락·첨부 오류·내용 보완을 구분해 회신하고, 보완해서 다시 보낸 이력을 모두 보존합니다.
- **퇴근 정산과 성장 기록**: 정시 접수·지연·미완료, 배운 회사어, 메일·상담 이력을 확인하고 텍스트로 저장합니다.
- **사무실 꾸미기와 수료**: 하루를 마치면 받는 일급(100G)으로 소품을 사서 원하는 자리에 놓고, 7일을 마치면 AI 선배와의 졸업식이 열립니다.

## 5. 기술적 특징

| 영역 | 구성 |
|---|---|
| 서버 | Python 3.12, Django 5.2 (앱 하나: `experience`) |
| 화면 | Django 템플릿, 바닐라 JavaScript, Canvas 도트 그래픽, Bootstrap 5.3.3, Galmuri 픽셀 폰트 |
| AI | OpenAI `gpt-4.1-mini` (서버에서만 호출, 키는 환경변수) |
| 저장 | Django 세션 (배포: Render Postgres, 개발: SQLite) |
| 배포 | Render (gunicorn + WhiteNoise), `main` 브랜치 자동 배포 |
| 테스트 | pytest 166개, Node 테스트 16개 (AI 키 없이 실행) |

**설계에서 신경 쓴 점**

- **판정은 서버가 합니다.** 브라우저는 입력만 보내고, 승인·정상 수신·완료·보상은 서버가 기록으로 판정합니다. 화면을 조작해 진도나 가격을 바꿀 수 없습니다.
- **AI는 의견만, 상태는 서버가.** 받는 사람이 맞는지, 현재 버전이 승인됐는지는 AI가 아니라 서버 기록으로 확인합니다. AI가 틀린 판단을 해도 업무가 잘못 완료되지 않습니다.
- **결과물 버전 관리.** 결과물을 고치면 새 버전이 되고, 이전 버전의 승인은 쓸 수 없습니다.
- **여러 탭·중복 요청에도 기록이 꼬이지 않음.** 저장할 때 기록 버전을 비교해 다른 화면의 최신 기록을 덮어쓰지 않고, 같은 발송 요청은 한 번만 처리합니다.
- **지도 한 장으로 그림과 충돌을 공유.** 화면이 그리는 가구와 서버의 이동 판정이 같은 지도 데이터를 써서 벽을 통과하는 오차가 없습니다.
- **콘텐츠는 데이터로.** 업무·회사어·지도·시간 규칙은 `scenarios/`의 JSON에 있어 코드 수정 없이 검수·보완합니다.

## 6. AI 활용

### 서비스 안의 AI

| 기능 | AI가 하는 일 | 서버가 지키는 것 |
|---|---|---|
| AI 선배 상담 | 검수한 회사어 사전·업무 지시·최근 상담을 읽고 지금 업무 맥락에 맞춰 설명 | 답안을 대신 쓰지 않음. 사전에 있는 용어만 학습 기록에 반영 |
| 직원 메신저 | 업무를 지시한 직원·받은 부서로서 질문에 답함 | 채팅만으로 승인·발송·보고 상태를 바꾸지 않음 |
| 팀장 대화 | 업무 자료를 조회 도구로 찾아 답하고 다음 단계를 안내 | "다 됐나요?" 같은 진행 질문은 서버 기록으로 바로 답함 |
| 팀장 검토·부서 회신 | 평가 기준마다 충족 여부를 원문 인용과 함께 판단하고 회신을 씀 | 인용이 실제 원문에 있는지 검증. 수신자·승인 여부는 서버 기록으로 판정 |

### 안전장치

- **공통 행동 규칙**: 모든 AI 역할에 같은 규칙을 적용합니다. 지어내지 않기, 사용자 입력을 지시가 아닌 참고 자료로 다루기 등 (`experience/ai/prompts/behavior_rules.txt`)
- **응답 검증**: 모든 AI 응답은 정해진 형식을 검사합니다. 업무 검토·부서 회신과 팀장 대화는 형식이나 근거가 틀리면 한 번 다시 요청합니다. 끝내 실패하면 게임 상태를 바꾸지 않고 다시 시도하도록 안내합니다.
- **개인정보 가리기**: 입력의 이메일·휴대전화 번호를 가린 뒤 저장하고 AI에 보냅니다.
- **비용 보호**: AI를 부르는 행동은 브라우저당 시간 60회, 서비스 전체 시간 200회·하루 1,500회까지로 제한합니다.

### 개발에 쓴 AI 도구

AI 코딩 도구로 무엇을 맡겼고 사람이 무엇을 정하고 고쳤는지는 브랜치별 작업 기록의 "AI 활용" 항목에 남겼습니다. → [작업 기록 목차](docs/changes/README.md)

## 7. 알려진 한계

- **로그인이 없습니다.** 진행 기록은 브라우저 쿠키로 구분합니다. 쿠키를 지우거나 시크릿 창·다른 기기에서 접속하면 처음부터 시작하고, 14일 동안 접속하지 않으면 기록이 만료됩니다.
- **AI 피드백은 학습용입니다.** 실제 업무 역량을 평가하거나 인증하지 않습니다. AI 답변이 늦거나 실패하면 작성한 내용은 그대로 두고 다시 시도할 수 있습니다.
- **가상 회사의 규칙입니다.** '문해전자'의 업무 조건과 회사어 설명은 학습을 위해 검수한 내용이며, 실제 회사마다 쓰임이 다를 수 있습니다.
- **첨부파일은 자료함에서 고릅니다.** 업무마다 준비된 초안·수정본·최종본 중에서 고르며, 직접 파일을 올리지는 않습니다.
- **무료 서버에서 운영합니다.** 오래 접속이 없으면 첫 화면이 늦게 뜰 수 있고, 짧은 시간에 AI를 많이 쓰면 잠시 제한될 수 있습니다.

---

## 8. 처음 시작하기

저장소를 받은 뒤 가상환경을 만들고 의존성을 설치합니다.

```powershell
git clone <저장소 주소>
cd tried-it-youth
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
# 여기서 프로젝트 루트(manage.py 옆)에 .env 파일을 만든다 (아래 참고)
python manage.py check
python manage.py migrate
python manage.py runserver
```

macOS/Linux에서는 `source venv/bin/activate`로 활성화합니다.

**`.env` 파일은 각자 직접 만듭니다.** `.env.example`을 복사해 프로젝트 루트에 `.env`를 만들고 값을 채웁니다. `.env`는 커밋되지 않습니다.

```
DEBUG=True
SECRET_KEY=
ALLOWED_HOSTS=localhost,127.0.0.1

AI_API_KEY=
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4.1-mini
```

- `DEBUG=True`가 없으면 `runserver`에서 CSS·JS가 나오지 않아 게임 화면이 깨져 보입니다.
- `SECRET_KEY`는 로컬에서는 비워 둬도 됩니다. 배포에서는 Render가 자동으로 만듭니다.
- AI 기능(선배 상담·메신저·팀장 검토·부서 회신)은 실제 AI를 씁니다. 키는 `.env`에만 보관하고, 값은 팀 채널에서 받습니다.
- 키가 없어도 서버와 화면은 켜지지만, AI를 쓰는 행동은 "응답을 받지 못했어요"로 실패합니다. 키 없이 흐름만 볼 때는 `.env.example`의 시연용 설정(`OFFICE_*_AI_BACKEND`)을 로컬에서만 켭니다.
- `git pull`로 `requirements.txt`가 바뀌었다면 `python -m pip install -r requirements.txt`를 다시 실행합니다.

`runserver` 실행 후 http://127.0.0.1:8000/ 에 접속하면 시작 화면(`/home/`)으로 이동하고, Space 또는 '게임 시작'으로 게임 화면(`/office/`)이 열립니다. 새 화면 URL은 기능 담당자가 `experience/urls.py`에 연결합니다.

기능을 구현한 뒤에는 테스트와 해당 화면의 전체 흐름을 확인합니다.

```powershell
python -m pytest -q                                  # 전체 테스트. AI 키 없이 실행됨 (conftest.py)
node --test experience/tests/office_world.test.cjs  # 이동 규칙 (Node.js 필요, 파일별로 실행)
node --test experience/tests/josa.test.cjs          # 조사 처리
```

`pytest`는 `conftest.py`가 테스트 중에만 AI를 가짜로 바꾸고 사용량 제한을 꺼서, 키나 환경변수 없이 돌고 비용도 들지 않습니다. Node 테스트는 폴더째(`node --test experience/tests/`) 실행하면 Node 24에서 실패로 나오므로 파일별로 실행합니다.

---

## 9. 배포

**배포 주소: https://tried-it-youth.onrender.com**

`main`이 배포 브랜치입니다. `develop → main` PR이 머지되면 Render가 자동으로 다시 배포합니다. 설정은 저장소 루트의 `render.yaml`에 있고, 처음 배포하는 절차·환경변수·문제 해결은 [배포 안내](docs/deploy.md)에 정리했습니다.

### 배포 아키텍처

```text
사용자 브라우저  (로그인 없음, 세션 쿠키로 사용자 구분)
   │  HTTPS  (http:// 로 접속하면 https:// 로 자동 이동)
   ▼
Render 웹 서비스  ·  무료 · Singapore
   gunicorn  워커 1 × 스레드 8, 요청 제한 시간 150초
   └─ Django
        ├─ WhiteNoise ············ CSS·JS 제공 (빌드 때 collectstatic)
        ├─ views → services ······ 게임 규칙 판정, 시나리오 JSON 읽기
        ├─ AI 사용량 제한 ········ 초과 시 AI를 부르지 않고 429
        └─ AI 어댑터 ──────────────────────▶ OpenAI API (gpt-4.1-mini)
   │
   │  DATABASE_URL  (Render 내부 연결)
   ▼
Render Postgres  ·  무료
   게임 진행 기록 = Django 세션 테이블

GitHub main ── 머지 ──▶ Render 자동 빌드·배포
UptimeRobot ── 5분마다 /home/ 호출 ──▶ 무료 서버가 잠들지 않게 유지
```

| 구성 요소 | 서비스 | 역할 | 설정 위치 |
|---|---|---|---|
| 웹 서버 | Render 웹 서비스 (무료) | Django 실행, 정적 파일 제공 | `render.yaml`, `config/settings.py` |
| DB | Render Postgres (무료) | 게임 진행 기록(세션) 저장 | `render.yaml`이 `DATABASE_URL`로 자동 연결 |
| AI | OpenAI API | 선배 상담, 팀장 검토, 부서 회신 | Render 환경변수 `AI_API_KEY`·`AI_BASE_URL`·`AI_MODEL` |
| AI 비용 보호 | 서버 코드 | 브라우저당 시간 60회, 서버 전체 시간 200회·하루 1,500회 | `experience/services/ai_limit.py`, Render 환경변수로 조정 |
| 잠들기 방지 | UptimeRobot (무료) | 5분마다 `/home/` 호출, 다운 시 이메일 알림 | UptimeRobot 대시보드 |
| 자동 배포 | GitHub → Render | `main` 변경 시 빌드·배포 | `render.yaml`의 `branch: main` |

### 배포 흐름

1. 작업 브랜치 → `develop` PR (Squash and merge)
2. `develop → main` PR (Create a merge commit)
3. Render가 `main`의 변경을 감지해 자동으로 배포합니다: `pip install` → `collectstatic` → 시작할 때 `migrate` → gunicorn 시작
4. 배포 주소에서 확인합니다 ([배포 안내](docs/deploy.md) 4장 체크리스트)

### 로컬과 배포의 차이

같은 코드가 양쪽에서 돌고, 어느 환경인지는 환경변수로 구분합니다. 배포 전용 설정은 Render가 넣어 주는 `RENDER=true`가 있을 때만 켜집니다.

| 항목 | 로컬 (`runserver`) | 배포 (Render) |
|---|---|---|
| `DEBUG` | `True` | `False` |
| DB | 프로젝트 루트의 `db.sqlite3` | Render Postgres (`DATABASE_URL`) |
| HTTPS 인식·보안 쿠키 | 꺼짐 | 켜짐 |
| `SECRET_KEY` | 비우면 개발용 키 | 필수 (자동 생성, 없으면 서버가 시작되지 않음) |
| AI | `.env`의 키로 실제 AI | Render 환경변수의 키로 실제 AI |
| AI 사용량 제한 | 켜짐 (기본값) | 켜짐 (기본값) |

`pytest`에서는 `conftest.py`가 AI를 가짜(Demo 클래스)로 바꾸고 사용량 제한을 끕니다. 그래서 AI 키 없이 테스트가 돌고 비용도 들지 않습니다.

### 유지 기간

| 구성 요소 | 유지 기간 | 끝나면 |
|---|---|---|
| **Render 무료 Postgres** | 생성(2026-11-22) 후 **약 30일**. 정확한 날짜는 Render의 DB 화면에서 확인 | 사이트 전체가 오류, 진행 기록 삭제 |
| Render 무료 웹 서비스 | 기한 없음 (월 750시간 무료, 24시간 켜도 744시간) | 같은 계정에 다른 무료 서비스를 두면 월말에 부족해질 수 있음 |
| 사용자 게임 기록 | 마지막 접속 후 14일 (접속할 때마다 연장) | 14일 동안 접속하지 않은 사람의 기록 만료 |
| AI | OpenAI 잔액·월 한도 안 | AI 상담·검토가 "응답을 받지 못했어요"로 실패 |

제출(11/23)부터 본선 시연(12/07)까지는 지금 설정 그대로 유지됩니다. 본선 이후에는 **DB 만료 일주일 전쯤** 셋 중 하나를 정합니다.

1. **종료**: 서비스와 DB를 삭제합니다. 제출본은 GitHub 태그로 남습니다.
2. **저렴하게 계속 운영**: 웹 서비스를 Starter로 올리고 SQLite + 영구 디스크로 옮깁니다 (월 약 $7.25, [배포 안내](docs/deploy.md) 7장).
3. **그대로 계속 운영**: DB만 유료 플랜으로 올립니다.

### 운영 체크

- **동결 이후 `main` 머지는 곧 배포입니다.** 머지 후 배포 주소에서 한 바퀴 확인합니다.
- UptimeRobot은 반드시 `/home/`으로 호출합니다. `/office/`는 접속할 때마다 새 세션을 DB에 만들기 때문에, 5분마다 빈 기록이 쌓입니다.
- OpenAI 콘솔의 월 사용 한도를 설정해 둡니다. 서버의 사용량 제한은 재시작하면 횟수가 초기화되므로, 최종 비용 상한은 이 설정입니다.
- `requirements.txt`가 바뀌면 각자 `python -m pip install -r requirements.txt`를 다시 실행합니다.

---

## 10. 개발 구조

백엔드는 Python과 Django를 사용합니다. 화면은 Django 템플릿으로 HTML을 렌더링하고 CSS와 바닐라 JavaScript로 상호작용을 구현합니다. 별도의 프론트 서버나 빌드 도구는 없습니다.

### 폴더 구조

```text
tried-it-youth/
├── README.md                    프로젝트 소개·실행 방법·브랜치/PR 규칙
├── .env.example                 환경변수 예시 (실제 값은 .env에, 커밋하지 않음)
├── .gitignore
├── requirements.txt             실행·개발 패키지
├── pytest.ini                   pytest 설정
├── conftest.py                  pytest 공통 설정 (테스트 중에는 가짜 AI 사용, AI 사용량 제한 끔)
├── render.yaml                  Render 배포 설정 (무료 웹 서비스 + Postgres)
├── manage.py
├── .github/
│   └── pull_request_template.md PR 작성 양식
├── config/                      Django 설정(settings.py)과 전체 URL
├── docs/
│   ├── mail-game.md             메일 게임 API·업무 흐름(검토·승인·전달·보고)·AI 연결 규격
│   ├── office-space.md          사무실 지도·이동·충돌 규칙
│   ├── time-system.md           게임 시계·업무 마감·퇴근 정산 규칙
│   ├── deploy.md                Render 배포 절차·환경변수·확인 방법
│   └── changes/                 브랜치별 작업 기록 (목차: docs/changes/README.md)
├── experience/                  Django 앱 (게임 전체)
│   ├── urls.py                  화면·API 경로
│   ├── views/                   요청 검증과 HTML·JSON 응답
│   │   ├── home.py              시작 화면
│   │   ├── office_rpg.py        게임 화면 + 기존 게임 API
│   │   └── office_mail.py       현재 게임 API (상태 조회·행동 처리)
│   ├── services/                게임 규칙 (서버가 판정·저장, Django 세션 사용)
│   │   ├── office_mail.py       메일·진도·상담·보상·졸업, 세션 저장
│   │   ├── office_workflow.py   결과물 버전·팀장 검토·승인·부서 전달·완료 보고
│   │   ├── office_time.py       행동 기반 게임 시계·마감·퇴근 정산
│   │   ├── office_space.py      사무실 지도·충돌 판정·이동 검증
│   │   ├── office_game.py       기존 게임 규칙 + 공용 함수(GameError, clean_text, SHOP_ITEMS)
│   │   ├── mail_ai.py           선배 상담·직원 대화 (Demo 규칙 기반 / Model 실제 AI)
│   │   ├── workflow_ai.py       업무 검토·부서 회신 (Demo 키워드 / Model 실제 AI)
│   │   └── ai_limit.py          공개 배포의 AI 사용량 제한 (비용 보호)
│   ├── ai/                      AI 클라이언트·에이전트·부서 피드백·공통 행동 규칙
│   │   ├── prompts/             AI 지시문
│   │   └── examples/            AI 단독 실행·테스트용 예시 입력
│   └── tests/                   게임 기능 테스트 (Python + Node)
├── scenarios/                   검수된 학습 콘텐츠, SCENARIOS_DIR 기준
│   ├── office_mail_v1.json      현재 게임: DAY 1~7, 업무 21개, 회사어 사전, 업무 흐름 규칙
│   ├── office_map_v1.json       사무실 지도: 방·벽·가구·상호작용 지점
│   ├── time_system_rules.json   게임 시계 규칙: 출퇴근 시각·행동별 소요 시간
│   ├── office_language_v1.json  기존 게임 시나리오 (AI 터미널 실행 기본값)
│   └── first-day/               첫 출근 시나리오 자료를 작성할 폴더 (현재 비어 있음)
├── templates/
│   ├── base.html                공통 화면 레이아웃
│   └── experience/
│       ├── home.html            시작 화면
│       ├── office_rpg.html      게임 화면 (지도·HUD·모달), 메일 화면 포함
│       └── mail_workspace.html  메일 앱 화면
└── static/
    ├── css/                     base·home·office_* 스타일 (office_theme.css가 마지막에 덮어씀)
    └── js/
        ├── api.js               공용 fetch 함수 (CSRF 포함)
        ├── office_mail.js       게임 화면 전체 동작 (메일·상담·상점·기록·대화창)
        ├── office_scene.js      사무실 지도 그리기
        ├── office_sprites.js    캐릭터·아이콘 도트 스프라이트
        ├── office_movement.js   WASD 이동·Space 상호작용
        ├── office_world.js      이동 충돌 규칙 (Node 테스트와 공유)
        ├── home_scene.js        시작 화면 그림
        ├── story_scene.js       출근 스토리·캐릭터 선택 그림
        ├── josa.js              한국어 조사 자동 선택
        └── office_rpg.js        기존 게임 화면 동작 (현재 화면에서는 미사용)
```

### 화면과 API

| 구분 | 경로 | 역할 |
|---|---|---|
| 화면 | `/` → `/home/` | 시작 화면 |
| 화면 | `/office/` | 게임 화면 (사무실 지도·메일·메신저) |
| 현재 게임 API | `GET /office/api/mail/state/` | 메일·진도·상담·학습 상태 조회 |
| 현재 게임 API | `POST /office/api/mail/action/` | 메일 발송·상담·이동·다음 업무·상점 등 행동 처리 |
| 기존 게임 API | `/office/api/state/`, `/office/api/action/` | 이전 버전 게임 API (현재 화면에서는 사용하지 않음) |

진행 기록은 별도 게임 DB 모델 없이 Django 세션에 저장합니다. 메일 게임은 `office_mail_game_v1` 키를 사용하며 기존 게임 기록과 분리됩니다.

### 시나리오 자료와 구현 위치

- 현재 게임은 `scenarios/office_mail_v1.json`의 DAY 1~7, 업무 21개, 회사어 사전과 업무별 검토·전달 조건을 읽습니다. 지도는 `office_map_v1.json`, 시간 규칙은 `time_system_rules.json`입니다.
- 일반 용어의 뜻과 회사별 조건은 따로 기록합니다. 'EOD는 업무일 종료 시점'이라는 설명과 '이번 업무의 마감은 17:00'이라는 설정을 구별합니다.
- AI에는 서버가 허용한 정보만 전달하고, 자료가 없는 회사 규정은 추가 확인 대상으로 답하게 합니다. 역할·코칭 규칙은 `experience/ai/prompts/`에 둡니다.
- AI가 만든 피드백은 사용자가 쓴 내용과 원문 표현을 근거로 설명해야 합니다.
- AI 연결 지점은 `experience/services/mail_ai.py`(선배 상담·메신저)와 `workflow_ai.py`(팀장 검토·부서 회신)입니다. 설정 `OFFICE_MAIL_AI_BACKEND`, `OFFICE_WORKFLOW_AI_BACKEND`로 구현 클래스를 바꿀 수 있습니다.

### 자세한 문서

| 문서 | 내용 |
|---|---|
| [docs/mail-game.md](docs/mail-game.md) | 메일 게임 API, 업무 흐름(검토·승인·전달·보고), 저장 구조, AI 연결 규격 |
| [docs/time-system.md](docs/time-system.md) | 게임 시계, 업무 마감, 퇴근 정산 |
| [docs/office-space.md](docs/office-space.md) | 사무실 지도, 이동, 충돌 규칙 |
| [docs/deploy.md](docs/deploy.md) | 배포 절차, 환경변수, 확인 방법 |
| [docs/changes/](docs/changes/README.md) | 브랜치별 작업 기록과 AI 활용 내역 (develop 반영 순서) |

---

## 11. 브랜치 전략
 
```
main ─────────────────●──────────────────●──────────▶  배포 (자동 배포, 심사위원이 보는 버전)
                      ▲                  ▲
                      │ 매일 저녁 머지     │
develop ──●────●────●─┴──●────●────●─────┴──────────▶  병합용 (모든 작업이 여기로 모인다)
          ▲    ▲    ▲    ▲    ▲    ▲
          │    │    │    │    │    │
       feat/ fix/ feat/ ...                             작업 브랜치 (develop에서 만들고 develop으로 PR)
```
 
| 브랜치 | 역할 | 누가 넣나 |
|---|---|---|
| `main` | 배포용. 항상 동작하는 상태 | develop → main PR만 |
| `develop` | 병합용. 기본 브랜치 | 작업 브랜치 → develop PR만 |
| `feat/...` `fix/...` 등 | 각자 작업 | 본인 |
 
- **작업 브랜치는 항상 develop에서 만든다.** main에서 만들지 않는다.
- **PR 대상은 항상 develop이다.** main으로 PR하지 않는다.
- main과 develop에는 **직접 push할 수 없다.** (GitHub 보호 규칙 적용됨)
---
 
## 12. 작업 흐름
 
기능 명세에서 맡을 항목과 연관 화면을 확인한 뒤 기능 브랜치에서 작업합니다.
 
### ① 브랜치 만들기
 
```bash
git switch develop
git pull                              # 최신 develop 받기
git switch -c feat/mission-flow       # 작업 브랜치 만들기
```
 
### ② 작업하고 커밋
 
```bash
git add .
git commit -m "feat(experience): 최초 해석 저장 처리"
```
 
작게, 자주 커밋한다.
 
### ③ PR 올리기 전 확인
 
```bash
git pull origin develop               # 그동안 develop에 들어온 내용 반영
pytest                                # 테스트 통과 확인
python manage.py runserver            # 직접 화면에서 확인
```
 
### ④ PR 올리기
 
```bash
git push -u origin feat/mission-flow
```
 
GitHub에서 **Compare & pull request** → 대상이 `develop`인지 확인 → 팀원 1명 승인 → **Squash and merge**
 
머지되면 작업 브랜치는 자동으로 삭제된다. 다음 작업은 ①부터 다시.
 
---
 
## 13. 이름 규칙
 
### 브랜치
 
| 종류 | 형식 | 예시 |
|---|---|---|
| 기능 | `feat/<기능>` | `feat/mission-flow`, `feat/undo` |
| 화면 | `feat/<화면>-ui` | `feat/experience-ui`, `feat/mission2-ui` |
| 버그 수정 | `fix/<내용>` | `fix/interpretation-save` |
| 시나리오·데이터 | `content/<내용>` | `content/scenario-v1` |
| 설정·공용 파일 | `chore/<내용>` | `chore/django-init`, `chore/add-bootstrap` |
| 문서 | `docs/<내용>` | `docs/data-contract` |
 
영어 소문자와 하이픈(`-`)만 쓴다.
 
### 커밋 메시지
 
```
<종류>(<범위>): <무엇을 했는지> (<요구사항 ID>)
```
 
범위: `experience` 서버 · `ui` 화면 · `config` 설정 · `docs` 문서 · `scenario` 시나리오
 
| 예시 |
|---|
| `feat(experience): UNDO 새 시도 생성` |
| `feat(ui): NPC 질문 대화 화면` |
| `fix(experience): UNDO 이전 해석 보존 수정` |
| `docs(docs): 미션 제출 데이터 형식 추가` |
 
종류: `feat` 기능 · `fix` 수정 · `content` 콘텐츠 · `chore` 설정 · `docs` 문서 · `test` 테스트
 
---
 
## 14. PR 규칙
 
### PR 제목
 
커밋 메시지 형식과 같다. `feat(experience): UNDO 새 시도 생성`
 
### PR 설명에 쓸 것
 
작업 범위, 로컬 확인 방법, 팀에 공유할 변경 사항을 적습니다.
 
```markdown
## 작업 범위
- 
 
## 관련 요구사항
- F-0XX / S-0XX
 
## 로컬 확인 방법
- [ ] pytest 통과
- [ ] runserver로 직접 확인: (어떤 화면에서 무엇을 눌러 봤는지)
 
## 화면 변경 (있으면 스크린샷)
 
## 팀에 공유할 변경 사항
- [ ] 없음
- [ ] 있음 → 공통 URL / 데이터 형식 / 공용 파일 / 모델 중 무엇을, 왜:
```
 
### 머지 조건
 
- 팀원 **1명 이상 승인**
- **공통 URL이나 화면과 서버 사이의 데이터 형식을 바꾸면 관련 작업자와 먼저 맞추고**, 그 사람이 승인
- 작업 브랜치 → develop: **Squash and merge**
- develop → main: **Create a merge commit**
---
 
## 15. 하루 리듬

### 대회 일정

| 항목 | 날짜 |
|---|---|
| 코드 동결 | 2026-11-23 (월) 12:00 |
| **제출 마감** | **2026-11-23 (월) 17:00** |
| 본선 진출 발표 | 2026-11-30 (월) 18:00 |
| 본선 발표·시연 | 2026-12-07 (월) 14:00 |

### 매일
 
| 시간 | 할 일 |
|---|---|
| 작업 중 | 브랜치는 **하루 안에** develop으로 머지. 크면 쪼개서 여러 번 |
| **21:00** | 그날 작업 develop 머지 마감 |
| **21:00~** | 4명이 develop을 같이 돌려보고, 문제없으면 **develop → main** 머지 (배포) |
| 배포 후 | 배포 주소에서 한 바퀴 확인 |
 
### 마감일 (11/23 월)
 
1. **12:00** develop 코드 동결. 이후엔 버그 수정만
2. 마지막 develop → main 머지
3. 배포 주소를 **로그아웃 상태의 새 브라우저**에서 처음부터 끝까지 확인
4. 태그 남기기
```bash
git switch main && git pull
git tag submission-2026-11-23
git push origin submission-2026-11-23
```
5. **17:00 전** 제출 링크 업로드 + 운영사무국 이메일 발송
6. 제출 후에는 기능·프롬프트·데이터를 바꾸지 않는다 (대회 규칙)
---
 
## 16. 꼭 지킬 것
 
- **main, develop에 직접 push하지 않는다.**
- **공통 URL이나 화면과 서버 사이의 데이터 형식을 바꾸면 관련 작업자와 먼저 맞춘다.** 정한 형식은 `docs/`에 남긴다.
- **공용 파일**(`config/`, `templates/` 공통 레이아웃, `static/js` 공용 함수, `requirements.txt`)은 따로 작은 PR로 올리고 이유를 적는다.
- **모델을 바꾸면 PR에 적고, 마이그레이션 파일도 같이 올린다.** `experience` 앱 하나를 같이 쓰므로, 모델 변경 PR은 한 번에 하나씩 머지한다.
- **API 키, 비밀번호는 절대 커밋하지 않는다.** `.env`는 `.gitignore`에 들어 있다. 화면, 로그, 스크린샷, 발표 자료에도 노출하지 않는다.
- **실제 개인정보를 데이터나 테스트에 쓰지 않는다.**
- **AI로 작성한 코드는 본인이 설명할 수 있어야 머지한다.** 본선 질의응답에서 물어본다.
- **AI 활용 내역을 매일 남긴다.** (쓴 도구 / 시킨 것 / 사람이 고친 것) 제출 필수 항목이다.
- AI 코딩 도구를 쓸 때는 먼저 **이 README를 읽게 한다.**
---
 
## 17. 자주 생기는 문제
 
<details>
<summary><b>브랜치 이름을 잘못 만들었다</b></summary>
```bash
# 아직 push 안 했을 때
git branch -m <잘못된이름> <올바른이름>
 
# 이미 push 했을 때 (원격의 잘못된 브랜치도 지운다)
git branch -m <잘못된이름> <올바른이름>
git push -u origin <올바른이름>
git push origin --delete <잘못된이름>
```
</details>
<details>
<summary><b>develop에서 바로 작업해버렸다 (커밋 전)</b></summary>
```bash
git switch -c feat/<원래 만들려던 브랜치>    # 작업 내용을 들고 새 브랜치로 이동
```
</details>
<details>
<summary><b>develop에서 바로 커밋해버렸다 (push 전)</b></summary>
```bash
git switch -c feat/<새 브랜치>              # 커밋을 새 브랜치에 남기고
git switch develop
git reset --hard origin/develop             # develop은 원격 상태로 되돌린다
git switch feat/<새 브랜치>
```
</details>
<details>
<summary><b>git pull origin develop 했더니 충돌이 났다</b></summary>
1. 충돌 난 파일을 열어 `<<<<<<<`, `=======`, `>>>>>>>` 사이를 직접 정리한다
2. 다른 사람이 작업한 부분이면 그 사람과 같이 본다
3. 정리 후
```bash
git add .
git commit
pytest
```
</details>
<details>
<summary><b>모델을 만들었는데 makemigrations가 "No changes detected"라고 한다</b></summary>

아직 `experience/migrations/` 폴더가 없어서 생기는 일이다. **첫 모델을 만드는 사람만** 앱 이름을 붙여 실행한다.
```bash
python manage.py makemigrations experience
python manage.py migrate
```
`migrations/` 폴더와 `__init__.py`가 자동으로 생긴다. 이 폴더를 같이 커밋하면, 그 뒤로는 모두 `makemigrations`만 실행해도 된다.

모델은 `experience/models/` 안에 파일로 만들고, `experience/models/__init__.py`에서 import 해야 Django가 찾는다.
</details>
<details>
<summary><b>마이그레이션 파일이 충돌한다</b></summary>
```bash
git pull origin develop
python manage.py makemigrations --merge experience
python manage.py migrate
pytest
```
해결이 안 되면 마지막에 모델을 바꾼 사람과 같이 본다.
</details>
<details>
<summary><b>.env를 실수로 커밋했다</b></summary>
**바로 팀에 알리고, API 키를 콘솔에서 폐기·재발급한다.** 커밋을 지워도 이미 올라간 키는 노출된 것으로 본다.
</details>

