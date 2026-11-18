# 해봤음청년
 
> 직무, 고르기 전에 해봤음.
 
해봤음청년은 청년이 실제와 유사한 업무를 경험하고, 어떤 활동에 흥미를 느끼는지 알아보는 AI 직무 체험 서비스입니다.
 
**2026 대한민국 청년 CAREER FAIR AI 해커톤** · 팀 썬글라스 · 성현제, 제다현, 박재원, 최인우
 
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
5. [브랜치 전략](#5-브랜치-전략)
6. [작업 흐름](#6-작업-흐름)
7. [이름 규칙](#7-이름-규칙)
8. [PR 규칙](#8-pr-규칙)
9. [하루 리듬](#9-하루-리듬)
10. [꼭 지킬 것](#10-꼭-지킬-것)
11. [자주 생기는 문제](#11-자주-생기는-문제)
---
 
## 1. MVP 사용자 흐름
 
```
직무·활동 선택 → AI 팀장 브리핑 → 세 미션 → 피드백 → UNDO 재실험 → 두 시도 비교 → 활동별 회고
```
 
| 미션 | 사용자 결과물 |
| --- | --- |
| 무엇이 문제인가? | 분석 질문과 비교 기준 |
| 데이터는 무엇을 말하는가? | 조회 근거와 데이터 해석 |
| 그래서 무엇을 해야 하는가? | 근거를 바탕으로 한 행동 제안 |
 
첫 체험은 **데이터 분석가** 직무로 구성합니다. 프로젝트 소재와 데이터는 팀에서 선정합니다.
 
---
 
## 2. 공통 개발 기준
 
백엔드는 Python과 Django를 사용합니다. 화면은 Django 템플릿으로 HTML을 렌더링하고, 스타일과 상호작용은 CSS와 JavaScript로 구현합니다.
 
| 영역 | 사용 | 사용하지 않음 |
|---|---|---|
| 서버 | Django (서버 1개) | 프론트·백엔드 서버 분리 |
| 화면 | Django 템플릿 + HTML + **Bootstrap 5** (CDN, 버전 고정) | React, Vue, jQuery |
| 화면 동작 | 바닐라 JS (`fetch`, `addEventListener`) | npm 패키지, 빌드 도구 |
| DB | Django ORM · 개발 SQLite / 배포 Neon PostgreSQL | 직접 쓴 SQL |
| AI | Anthropic API, pydantic | |
| 배포 | **미정** (후보: Render). main 브랜치를 자동 배포하는 방식으로 정한다 | |
 
> 바닐라 JS = 라이브러리 없이 쓰는 순수 자바스크립트. 수업에서 배운 그 JS다.
 
### 폴더 구조
 
```text
tried-it-youth/
├── README.md                   프로젝트 안내·협업 규칙 (AI 코딩 도구도 먼저 읽게 함)
├── .gitignore                  venv/, .env, db.sqlite3 등 커밋 제외
├── .env.example                필요한 환경변수 이름 (값은 비움, 복사해서 .env로 씀)
├── requirements.txt            패키지 버전 고정 (pip freeze)
├── pytest.ini                  pytest가 Django 설정(config.settings)을 찾게 함
├── manage.py                   Django 명령 실행 (runserver, migrate 등)
├── .github/
│   └── pull_request_template.md PR 작성 양식
├── config/                     Django 설정과 URL (공용 파일, 수정 시 PR에 이유)
│   ├── settings.py             설정. 비밀 값·환경별 값은 .env에서 읽음
│   ├── urls.py                 최상위 주소. admin + experience.urls 연결
│   ├── wsgi.py                 배포 서버 진입점
│   └── asgi.py                 비동기 서버 진입점 (지금은 안 씀)
├── experience/                 Django 앱 (하나, 안에서 기능별로 나눔)
│   ├── apps.py                 앱 등록 정보
│   ├── admin.py                관리자 화면에 모델 등록
│   ├── urls.py                 앱 주소는 여기 한 곳에 (app_name = "experience")
│   ├── migrations/             모델 변경 기록 (모델 바꾸면 같이 커밋)
│   ├── models/                 데이터 모델. 기능별 파일을 만들고 __init__.py에서 import
│   ├── views/                  요청 받는 입구 (얇게, 규칙은 services로)
│   ├── services/               규칙: 단계 이동, UNDO, 두 시도 비교
│   ├── analytics/              계산: 조회·집계·검증 (AI가 숫자를 만들지 않게)
│   ├── ai/                     AI 호출·응답 형식 검사 (제공사 정해지면)
│   └── tests/                  pytest 테스트
├── templates/
│   └── base.html               공통 레이아웃, Bootstrap 5.3.3 CDN (공용 파일)
├── static/
│   ├── css/
│   │   └── base.css            공통 스타일 (Bootstrap 위에 덮어쓸 것만)
│   └── js/
│       └── api.js              공용 fetch 함수 apiPost() (공용 파일)
└── docs/                       사람이 읽는 문서 (팀 결정, 데이터 형식 약속)
```
 
### 폴더를 나눈 이유
 
| 원칙 | 폴더 |
|---|---|
| 4명이 같은 파일을 동시에 고치지 않도록 앱 안에서 기능별 파일로 나눈다 | `models/`, `views/`, `services/` |
| 수치 계산·집계는 코드가 하고, AI는 판단과 대화만 한다 | `analytics/` ↔ `ai/` |
 
---
 
## 3. 현재 단계
 
**협업 준비 단계**입니다. `config/`와 `experience/`는 Django 초기화 때 사용할 경로이며, 폴더의 `.gitkeep`은 Git에 구조를 함께 올리기 위한 빈 파일입니다.
 
Django 초기화 전에 **`.gitignore`부터** 올립니다. 그래야 `.env`(API 키)와 로컬 DB가 실수로 커밋되지 않습니다.
 
역할 분담 회의에서 아래를 정합니다.
 
- [ ] **프로젝트 소재와 데이터** ← 가장 먼저. 미션 내용, CSV, 프롬프트가 모두 여기에 달려 있다
- [ ] 각자 담당할 기능 (기능 명세 v1.2 기준)
- [ ] Django 초기화 담당자
- [ ] 첫 통합 점검 일정
- [ ] 배포 플랫폼 (후보: Render). 첫 배포는 11/19 안에 한 번 해본다
- [ ] 화면과 서버 사이의 데이터 형식, 시나리오 파일 형식 (`docs/`에 기록)
---
 
## 4. 처음 시작하기
 
> Django 초기화가 develop에 머지된 뒤부터 아래 순서가 동작합니다. 그 전에는 1번(저장소 받기)만 하면 됩니다.
 
```bash
# 1. 저장소 받기 (기본 브랜치가 develop이라 develop이 받아진다)
git clone <저장소 주소>
cd tried-it-youth
 
# 2. 가상환경
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
 
# 3. 패키지 설치
pip install -r requirements.txt
 
# 4. 환경변수 파일 만들기 (API 키는 팀 채널에서 받는다. 절대 커밋하지 않는다)
cp .env.example .env
 
# 5. DB 만들고 실행
python manage.py migrate
python manage.py runserver      # http://127.0.0.1:8000 접속 확인
 
# 6. 테스트
pytest
```
 
---
 
## 5. 브랜치 전략
 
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
 
## 6. 작업 흐름
 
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
git commit -m "feat(experience): 미션 1 제출 처리 (F-006)"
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
 
## 7. 이름 규칙
 
### 브랜치
 
| 종류 | 형식 | 예시 |
|---|---|---|
| 기능 | `feat/<기능>` | `feat/mission-flow`, `feat/undo` |
| 화면 | `feat/<화면>-ui` | `feat/experience-ui`, `feat/mission2-ui` |
| 버그 수정 | `fix/<내용>` | `fix/query-rounding` |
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
| `feat(experience): UNDO 새 시도 생성 (F-014)` |
| `feat(ui): 미션 2 데이터 조회 화면 (S-005)` |
| `fix(experience): 평균 평점 반올림 오류 수정 (F-012)` |
| `docs(docs): 미션 제출 데이터 형식 추가` |
 
종류: `feat` 기능 · `fix` 수정 · `content` 콘텐츠 · `chore` 설정 · `docs` 문서 · `test` 테스트
 
---
 
## 8. PR 규칙
 
### PR 제목
 
커밋 메시지 형식과 같다. `feat(experience): UNDO 새 시도 생성 (F-014)`
 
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
 
## 9. 하루 리듬
 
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
 
## 10. 꼭 지킬 것
 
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
 
## 11. 자주 생기는 문제
 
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
 