# 해봤음청년

> 직무, 고르기 전에 해봤음.
> AI 팀장과 함께 실제 기업 사례 기반의 업무를 직접 해보고, 이 일이 나와 맞는지 판단하는 직무 탐색 서비스

**2026 대한민국 청년 CAREER FAIR AI 해커톤** · 팀 썬글라스 · 성현제, 제다현, 박재원, 최인우

| 항목 | 날짜 |
|---|---|
| 코드 동결 | 2026-11-23 (월) 12:00 |
| **제출 마감** | **2026-11-23 (월) 17:00** |
| 본선 진출 발표 | 2026-11-30 (월) 18:00 |
| 본선 발표·시연 | 2026-12-07 (월) 14:00 |

---

## 목차

1. [기술 스택](#1-기술-스택)
2. [처음 시작하기](#2-처음-시작하기)
3. [브랜치 전략](#3-브랜치-전략)
4. [작업 흐름](#4-작업-흐름)
5. [이름 규칙](#5-이름-규칙)
6. [PR 규칙](#6-pr-규칙)
7. [하루 리듬](#7-하루-리듬)
8. [꼭 지킬 것](#8-꼭-지킬-것)
9. [자주 생기는 문제](#9-자주-생기는-문제)

---

## 1. 기술 스택

| 영역 | 사용 | 사용하지 않음 |
|---|---|---|
| 서버 | Django (서버 1개) | 프론트·백엔드 서버 분리 |
| 화면 | Django 템플릿 + HTML + **Bootstrap 5** (CDN, 버전 고정) | React, Vue, jQuery |
| 화면 동작 | 바닐라 JS (`fetch`, `addEventListener`) | npm 패키지, 빌드 도구 |
| DB | Django ORM · 개발 SQLite / 배포 Neon PostgreSQL | 직접 쓴 SQL |
| AI | Anthropic API, pydantic | |
| 배포 | Render (main 브랜치 자동 배포) | |

> 바닐라 JS = 라이브러리 없이 쓰는 순수 자바스크립트. 수업에서 배운 그 JS다.

---

## 2. 처음 시작하기

```bash
# 1. 저장소 받기 (기본 브랜치가 develop이라 develop이 받아진다)
git clone <저장소 주소>
cd haebwasseum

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

## 3. 브랜치 전략

```
main ─────────────────●──────────────────●──────────▶  배포 (Render 자동 배포, 심사위원이 보는 버전)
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
- main과 develop에는 **직접 push할 수 없다.** (GitHub 보호 규칙)

---

## 4. 작업 흐름

### ① 브랜치 만들기

```bash
git switch develop
git pull                              # 최신 develop 받기
git switch -c feat/missions-undo      # 작업 브랜치 만들기
```

### ② 작업하고 커밋

```bash
git add .
git commit -m "feat(missions): UNDO 새 시도 생성 (F-014)"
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
git push -u origin feat/missions-undo
```

GitHub에서 **Compare & pull request** → 대상이 `develop`인지 확인 → 팀원 1명 승인 → **Squash and merge**

머지되면 작업 브랜치는 자동으로 삭제된다. 다음 작업은 ①부터 다시.

---

## 5. 이름 규칙

### 브랜치

| 종류 | 형식 | 예시 |
|---|---|---|
| 기능 | `feat/<앱>-<기능>` | `feat/missions-undo` |
| 화면 | `feat/ui-<화면>` | `feat/ui-mission2` |
| 버그 수정 | `fix/<앱>-<내용>` | `fix/analytics-rounding` |
| 시나리오·데이터 | `content/<내용>` | `content/scenario-v1` |
| 설정·공용 파일 | `chore/<내용>` | `chore/add-bootstrap` |
| 문서·규칙 | `docs/<내용>` | `docs/missions-contract` |

영어 소문자와 하이픈(`-`)만 쓴다.

### 커밋 메시지

```
<종류>(<앱>): <무엇을 했는지> (<요구사항 ID>)
```

| 예시 |
|---|
| `feat(missions): UNDO 새 시도 생성 (F-014)` |
| `feat(ui): 미션 2 데이터 조회 화면 (S-005)` |
| `fix(analytics): 평균 평점 반올림 오류 수정 (F-012)` |
| `docs(coach): AI 팀장 응답 형식 약속 추가` |

종류: `feat` 기능 · `fix` 수정 · `content` 콘텐츠 · `chore` 설정 · `docs` 문서 · `test` 테스트

---

## 6. PR 규칙

### PR 제목

커밋 메시지 형식과 같다. `feat(missions): UNDO 새 시도 생성 (F-014)`

### PR 설명에 쓸 것

```markdown
## 무엇을 했나
- 

## 관련 요구사항
- F-0XX

## 어떻게 확인했나
- [ ] pytest 통과
- [ ] runserver로 직접 확인

## 화면 변경 (있으면 스크린샷)

## 공용 파일이나 약속을 바꿨나
- [ ] 아니오
- [ ] 예 → 무엇을, 왜:
```

### 머지 조건

- 팀원 **1명 이상 승인**
- **약속(API, 모델 필드, 시나리오 형식)을 바꾼 PR**은 영향받는 담당자가 승인
- 작업 브랜치 → develop: **Squash and merge**
- develop → main: **Create a merge commit**

---

## 7. 하루 리듬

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

## 8. 꼭 지킬 것

- **main, develop에 직접 push하지 않는다.**
- **자기 담당 폴더만 수정한다.** 공용 파일(`config/`, `templates/base.html`, `static/js/api.js`, `requirements.txt`)은 따로 작은 PR로 올리고 이유를 적는다.
- **API 키, 비밀번호는 절대 커밋하지 않는다.** `.env`는 `.gitignore`에 들어 있다. 화면, 로그, 스크린샷, 발표 자료에도 노출하지 않는다.
- **실제 개인정보를 데이터나 테스트에 쓰지 않는다.**
- **마이그레이션은 자기 앱 것만 만든다.** 남의 마이그레이션 파일은 고치지 않는다.
- **AI로 작성한 코드는 본인이 설명할 수 있어야 머지한다.** 본선 질의응답에서 물어본다.
- **AI 활용 내역을 매일 남긴다.** (쓴 도구 / 시킨 것 / 사람이 고친 것) 제출 필수 항목이다.
- AI 코딩 도구를 쓸 때는 먼저 **`CLAUDE.md`를 읽게 한다.**

---

## 9. 자주 생기는 문제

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
2. 남의 담당 파일이면 그 담당자와 같이 본다
3. 정리 후
   ```bash
   git add .
   git commit
   pytest
   ```
</details>

<details>
<summary><b>마이그레이션 파일이 충돌한다</b></summary>

자기 앱이면:
```bash
git pull origin develop
python manage.py makemigrations --merge <앱 이름>
python manage.py migrate
```
남의 앱이면 그 담당자에게 알린다. 직접 고치지 않는다.
</details>

<details>
<summary><b>.env를 실수로 커밋했다</b></summary>

**바로 팀에 알리고, API 키를 콘솔에서 폐기·재발급한다.** 커밋을 지워도 이미 올라간 키는 노출된 것으로 본다.
</details>