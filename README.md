# 해봤음청년
 
> 첫 출근의 낯선 회사 말, 직접 해석하고 질문해보는 학습 서비스.
 
해봤음청년은 사회초년생과 첫 직장 생활을 준비하는 청년이 회사 용어와 업무 지시의 의미·시간·조건·순서를 이해하고, 모호한 내용을 질문하도록 돕는 AI 회사어 학습 서비스입니다.
 
**2026 대한민국 청년 CAREER FAIR AI 해커톤** · 팀 썬글라스 · 성현제, 제다현, 박재원, 최인우

**배포 주소: https://tried-it-youth.onrender.com** · 배포 구조와 운영은 [5. 배포](#5-배포)
 
| 항목 | 날짜 |
|---|---|
| 코드 동결 | 2026-11-23 (월) 12:00 |
| **제출 마감** | **2026-11-23 (월) 17:00** |
| 본선 진출 발표 | 2026-11-30 (월) 18:00 |
| 본선 발표·시연 | 2026-12-07 (월) 14:00 |
 
---
 
## 목차
 
1. [MVP 사용자 흐름](#1-mvp-사용자-흐름)
2. [공통 개발 기준](#2-공통-개발-기준)
3. [현재 단계](#3-현재-단계)
4. [처음 시작하기](#4-처음-시작하기)
5. [배포](#5-배포)
6. [브랜치 전략](#6-브랜치-전략)
7. [작업 흐름](#7-작업-흐름)
8. [이름 규칙](#8-이름-규칙)
9. [PR 규칙](#9-pr-규칙)
10. [하루 리듬](#10-하루-리듬)
11. [꼭 지킬 것](#11-꼭-지킬-것)
12. [자주 생기는 문제](#12-자주-생기는-문제)
---
 
## 1. MVP 사용자 흐름

회사 메시지 받기 → 낯선 표현 표시 → 최초 해석 작성 → NPC에게 질문 → 행동과 이유 제출 → 후속 상황·피드백 → UNDO 재해석 → 학습 리포트

| 단계 | 사용자가 하는 일 | 시스템이 제공할 기능 |
|---|---|---|
| 이해 | 메시지를 내 말로 풀이하고 모호한 표현 표시 | 원문·상황 안내, 최초 해석 저장 |
| 질문 | 용어 뜻과 마감·승인자·대상 등을 확인 | 검수한 용어와 가상 회사 설정 조회, 단계별 힌트 |
| 적용 | 행동을 선택하고 이유 작성 | 검수된 분기에 따른 후속 상황, 근거 기반 피드백 |
| 재해석 | UNDO로 추가 질문 후 다시 해석 | 원 시도 보존, 새 시도 생성, 전후 비교 |
| 회고 | 배운 표현과 혼동한 이유 확인 | 용어·시간·조건·순서별 학습 기록 |

예시 메시지는 “금일 EOD까지 기획안을 디벨롭해서 제 컨펌을 받은 뒤 유관부서에 노티해주세요.”입니다. 학습 기준은 용어 의미, 시간과 조건, 승인 후 공유 순서, 모호한 부분에 대한 확인 질문입니다. EOD의 정확한 시각과 관련 부서는 시나리오별 설정을 조회합니다.

MVP 콘텐츠는 가상 회사 메시지와 직접 검수한 회사어 약 30개를 목표로 준비합니다. 먼저 메시지 1개의 전체 학습 흐름을 연결하고, 콘텐츠를 늘립니다. 미션 내용과 평가 기준은 팀에서 검수합니다.

## 2. 공통 개발 기준

백엔드는 Python과 Django를 사용합니다. 화면은 Django 템플릿으로 HTML을 렌더링하고 CSS와 JavaScript로 상호작용을 구현합니다.

| 영역 | 구성 |
|---|---|
| 서버 | Django 서버 1개, experience 앱 |
| 화면 | Django 템플릿, HTML, Bootstrap 5.3.3, 바닐라 JavaScript |
| DB | 개발 SQLite. 배포는 Render Postgres (`DATABASE_URL`) |
| AI | 현재 GMS, 이후 OpenAI 직접 호출. 모델·키·주소는 서버 환경변수에서 읽도록 구현 |
| AI 응답 검증 | 구조화된 응답 필드와 근거 ID 검증. 구체 라이브러리는 구현 시 의존성에 추가 |
| 배포 | Render 무료 웹 서비스 + Postgres, `main` 브랜치 자동 배포. 절차·환경변수·확인 방법은 [배포 안내](docs/deploy.md) |

2D 사무실 RPG 시연안이 있습니다. 게임형 또는 일반 웹 학습형으로 제출할지는 팀에서 결정합니다. 화면은 동일한 Django 학습 API와 시나리오 자료를 사용하도록 구성합니다.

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

브랜치별 작업 기록과 AI 활용 내역은 [docs/changes/](docs/changes/README.md)에 `develop` 반영 순서대로 모여 있습니다.

### 시나리오 자료와 구현 위치

현재 메일 게임은 `scenarios/office_mail_v1.json`의 DAY 1~7, 미션 21개와 회사어 사전을 읽습니다. 기존 게임 API는 `scenarios/office_language_v1.json`을 계속 사용합니다.

`scenarios/first-day/`에는 다음 JSON 파일을 작성할 예정입니다. 현재는 폴더를 Git에 보관하는 `.gitkeep`만 있습니다.

| 예정 파일 | 포함할 내용 |
|---|---|
| project.json | 시나리오 ID·이름·버전·미션 순서 |
| glossary.json | 용어 ID·뜻·예문·오해 사례·주의사항 |
| missions.json | 업무 메시지·가상 회사 조건·공개 단계·선택 결과·피드백 기준 |

일반 용어의 뜻과 회사별 조건은 각각 기록합니다. ‘EOD는 업무일 종료 시점’이라는 설명과 ‘이번 미션에서 마감은 오후 6시’라는 설정을 구별합니다. 용어 ID와 미션 ID로 근거를 연결합니다.

AI 담당자는 `experience/ai/`에서 NPC 질문 의도, 용어·조건 조회, 단계별 힌트, 해석 피드백을 구현합니다. 역할·코칭 규칙은 `ai/prompts/`, 검수된 학습 자료는 `scenarios/`에 둡니다. 서버가 허용한 정보만 모델에 전달하고, 자료가 없는 회사 규정은 추가 확인 대상으로 응답합니다.

메일 게임의 AI 연결 지점은 `experience/services/mail_ai.py`입니다. 현재 `DemoMailAI`가 선배 상담과 직원 회신을 규칙 기반으로 처리합니다. AI 담당자는 `coach(context)`와 `reply(context)`를 구현한 어댑터를 `experience/ai/`에 추가하고 Django 설정의 `OFFICE_MAIL_AI_BACKEND`에 클래스 경로를 지정할 수 있습니다. 입력·출력 형식과 서버의 진행 판정 범위는 [메일 게임 연결 계약](docs/mail-game.md#ai-개발자용-교체-지점)을 참고합니다.

백엔드 담당자는 `services/`에서 미션 전환·가상 후속 상황·UNDO와 리포트를 처리합니다. `models/`에 1차와 재시도 기록을 저장하고, `views/`를 통해 화면과 연결합니다. 새 모델을 파일로 나누면 `models/__init__.py`에 등록합니다.

AI가 생성한 피드백은 사용자 해석과 원문 표현을 근거로 설명해야 합니다. 단계별 힌트는 먼저 생각할 질문, 핵심 표현, 구체적인 설명 순으로 제공합니다. 제출 후에는 필요한 설명을 제공하고 재해석을 유도합니다.

## 3. 현재 단계

Django 프로젝트 설정과 공통 HTML·CSS·JavaScript가 준비되어 있고, `/`에서 시작 화면(`/home/`)으로 이동한 뒤 2D 사무실과 메일 기반 회사어 학습 게임(`/office/`)을 실행할 수 있습니다.

### 최근 반영한 작업 (`feat/office-rpg`)

- **사무실 게임 기본 구현**: 캐릭터 선택, 출근 이야기, Canvas 사무실, DAY 1~7의 21개 미션과 회사어 도감을 구성했습니다.
- **메일 학습 화면 추가**: 받은편지함·보낸편지함·메일 작성·사내 주소록을 연결했습니다. 업무 지시를 읽고 안내된 직원에게 제목과 내용을 직접 작성하면 직원 회신으로 결과를 확인합니다. 메일은 게임 안에서만 처리하는 가상 메일입니다.
- **선배 상담과 재도전**: 회사어와 업무 조건을 질문할 수 있고, 메일 작성 중 상담 화면을 다녀와도 초안을 유지합니다. UNDO 후에도 이전 발송·회신을 보존해 재작성 전후를 비교합니다.
- **진도·보상·회고**: 성공한 미션부터 다음 업무로 진행하며, 하루 완료 시 100G를 한 번 지급합니다. 꾸미기 상점, 7일 수료·선배 작별, 메일·상담 이력과 성장 기록 조회·텍스트 저장을 제공합니다.
- **서버 처리와 테스트 추가**: 수신인·진행 상태·잔액을 서버에서 검증하고, 오래된 화면의 요청과 AI 오류 시 부분 저장을 막습니다. 전체 미션 진행, 재도전, 이력 보존, 세션 분리와 요청 검증을 확인하는 테스트를 추가했습니다.

### 게임 시간·동시 업무 (`feat/time`)

09:00 출근·18:00 퇴근을 행동 기반 게임 시계로 구현했습니다. 하루 3개 업무를 동시에 배정하고, 업무별 마감 시각과 기준(검토 요청/부서 전달)을 표시합니다. 사용자는 업무 순서를 직접 선택합니다. 마감 후 제출과 퇴근 시 미완료를 정산하며, 시간이 부족해 끝내지 못한 행동은 결과를 반영하지 않고 시도 기록만 보존합니다. 미완료 업무가 있어도 다음 DAY로 출근하고 자동 이월하지 않습니다. 7일·21개 업무의 정시 접수·지연·미완료와 결과물 수정 이력을 성장 기록에서 확인합니다. 상세 규칙·소요 시간·테스트 방법은 [시간 시스템 문서](docs/time-system.md)에 정리했습니다.

### 업무 검토·유관부서 전달 (`feat/workflow`)

팀장 지시 확인·질문 → 결과물 본문 저장 → 팀장 검토 → 보완 시 수정·재검토 → 현재 버전 승인 → 주소록에서 선택한 부서에 전달 → 부서 메신저 피드백 → 정상 수신 후 팀장에게 노티 완료 보고 → 다음 업무를 연결했습니다. 결과물을 수정하면 새 버전이 되며 이전 승인을 사용할 수 없습니다. 오발송·내용 보완·승인 미확인·정보 부족을 구분하고, 서버가 현재 승인 버전·정상 수신 건·최종 보고의 일치를 검증합니다.

기본 검토는 외부 호출이 없는 시연입니다. `.env`의 `OFFICE_WORKFLOW_AI_BACKEND=experience.services.workflow_ai.ModelWorkflowAI`로 기존 GMS/OpenAI 기반 검토와 `RecipientFeedbackAgent` 부서 회신을 연결할 수 있습니다. 구체적인 API·상태·재시도·세션 이전·검증 범위는 [메일 게임 개발 문서](docs/mail-game.md)를 참고합니다. 결과물은 본문 입력 방식이며 파일 첨부는 포함하지 않습니다.

### 사무실 이동·휴식 (`feat/toilet`)

1600×1080의 같은 사무실 맵을 **업무 공간·회의실 / 마케팅팀·인사·총무팀 / 화장실·탕비실**의 2열·3행으로 배치해 지도 영역을 채웠습니다. 회의 테이블·좌석·책상·서류장·소파·세면대·커피 머신 등 구역별 가구를 표시합니다. **WASD로만 이동**하고 가까운 장소에서 Enter 또는 아이콘 클릭으로 상호작용합니다. 지도 위 공간명·방향 문구와 하단 복도·자동 이동 버튼은 표시하지 않습니다. 화장실과 탕비실은 지도 배경으로 표시합니다. 캐릭터 위치는 Django 세션에 저장합니다.

조작법·수정 파일·검증·AI 활용 내역은 [화장실·탕비실 변경 기록](docs/changes/01-office-rpg-toilet.md), API·세션 구조와 학습 설명은 [공간 시스템 개발 안내](docs/office-space.md)를 참고합니다.

지도 전체는 하나의 큰 게임 프레임 안에 고정하고 주인공 아이콘만 WASD로 움직입니다. 메일은 브라우저 전체 화면으로 열고, 일반 대화·상점은 게임 프레임 안에서 엽니다. 모바일에서는 상태 카드를 지도 아래에서 가로로 넘겨 확인합니다.

| 구분 | 경로 | 역할 |
|---|---|---|
| 현재 메일 게임 | `GET /office/api/mail/state/` | 메일·진도·상담·학습 상태 조회 |
| 현재 메일 게임 | `POST /office/api/mail/action/` | 메일 발송·상담·UNDO·다음 업무·상점 등 처리 |
| 기존 게임 | `/office/api/state/`, `/office/api/action/` | 기존 게임 API 유지 |

진행 기록은 별도 게임 DB 모델 없이 Django 세션에 저장합니다. 메일 게임은 `office_mail_game_v1` 키를 사용하며 기존 게임 기록과 분리됩니다. 쿠키 삭제·세션 만료 시 진행 상태가 사라질 수 있습니다.

기본 선배 상담과 업무 검토는 **규칙 기반 시연**입니다. 기본 판정은 동의어 키워드 검색이므로 부정문이나 문맥의 의미를 정확히 평가하지 못합니다. 실제 GMS/OpenAI 기반 팀장 질문과 업무 검토·부서 피드백 연결은 구현되어 있으며, 검토·부서 피드백은 위 환경변수로 모델 모드를 선택합니다. API 입력·출력과 AI 교체 방법은 [메일 게임 문서](docs/mail-game.md)에 정리되어 있습니다.

다음 항목을 팀에서 맞춥니다.

- [ ] 첫 메시지와 학습 기준, 검수할 용어
- [ ] 질문·해석·피드백·UNDO 요청 및 응답 형식
- [ ] 시나리오 JSON 필드와 버전, 공개 단계
- [ ] NPC 대화·피드백·서버·화면 담당 경계
- [ ] 게임형 제출 여부와 화면 연동 담당
- [ ] 첫 통합 점검 일정과 배포 플랫폼

## 4. 처음 시작하기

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

**`.env` 파일은 각자 직접 만듭니다.** 프로젝트 루트에 `.env` 파일을 만들고 아래 내용을 넣습니다. `.env`는 커밋되지 않습니다.

```
DEBUG=True
SECRET_KEY=
ALLOWED_HOSTS=localhost,127.0.0.1
```

- `DEBUG=True`가 없으면 `runserver`에서 CSS·JS가 나오지 않아 게임 화면이 깨져 보입니다.
- `SECRET_KEY`는 로컬에서는 비워 둬도 됩니다. 배포에서는 반드시 값을 넣습니다.
- API 키는 `.env`에만 보관하고, 키 값은 팀 채널에서 받습니다.

현재 GMS 설정 이름은 `GMS_KEY`, `GMS_BASE_URL`이며, 호출 확인 모델은 `gpt-4.1-mini`입니다. AI를 쓰는 사람은 이 두 값을 `.env`에 추가합니다. 공통 AI 클라이언트를 구현할 때 `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`로 통합하는 방안을 검토하며, 바꾸면 이 README의 `.env` 안내도 함께 고칩니다.

현재 메일 게임은 API 키 없이 규칙 기반으로 실행됩니다. 위 환경변수만 추가해도 실제 AI가 연결되는 것은 아니며, AI 어댑터 구현과 `OFFICE_MAIL_AI_BACKEND` 설정이 필요합니다.

`runserver` 실행 후 http://127.0.0.1:8000/ 에 접속하면 시작 화면(`/home/`)으로 이동하고, '게임 시작'을 누르면 게임 화면(`/office/`)이 열립니다. 새 화면 URL은 기능 담당자가 `experience/urls.py`에 연결합니다. 기능 구현 후에는 `pytest`와 해당 화면의 전체 학습 흐름을 확인합니다.

출근 이야기가 끝나면 받은편지함에 오늘 업무 세 건이 도착합니다. 궁금한 점은 AI 선배 상담에서 질문하세요. 왼쪽 메일쓰기에서 받는 사람과 제목, 본문을 입력해 검토 요청과 업무 메일, 완료 보고를 보냅니다. 관련 자동 테스트와 JavaScript 문법 검사는 아래 명령으로 실행할 수 있습니다. `node --check`에는 Node.js가 필요합니다.

```powershell
python -m pytest experience/tests/test_office_mail.py -q
node --check static/js/office_mail.js
node --check static/js/office_scene.js
```

---

## 5. 배포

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

## 6. 브랜치 전략
 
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
 
## 7. 작업 흐름
 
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
 
## 8. 이름 규칙
 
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
 
## 9. PR 규칙
 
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
 
## 10. 하루 리듬
 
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
 
## 11. 꼭 지킬 것
 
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
 
## 12. 자주 생기는 문제
 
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

