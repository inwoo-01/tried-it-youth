# fix/firstpage 브랜치 작업 기록

이 브랜치는 Claude Code(AI 코딩 도구)와 대화하며 만들었습니다.
이 문서에는 어떤 요청이 오갔고, 그 결과 무엇이 추가·변경되었는지 정리했습니다.
리뷰하거나 이어서 작업할 때 참고하세요.

- 기준 브랜치: `develop` (`d2324d5`)
- 커밋
  - `651401c` chore(config): 로컬 Playwright MCP 설정 파일을 git에서 제외
  - `bd5dbf0` feat(ui): 픽셀 시작 화면 추가, 첫 접속 시 시작 화면으로 이동
  - `7cda632` feat(ui): 캐릭터 선택·출근 스토리를 게임형 모달로 개편

---

## 1. 한눈에 보기

| 영역 | 이전 | 이후 |
|---|---|---|
| 첫 접속 `/` | 게임 화면 | 시작 화면 `/home/`으로 리다이렉트 |
| 게임 화면 주소 | `/` | `/office/` |
| 시작 화면 `/home/` | 단순한 소개 화면 | 픽셀 디자인 + 아침 출근길 도트 애니메이션 |
| 캐릭터 선택 | 이모지 카드 2개, 누르면 바로 시작 | 전신 도트 캐릭터 카드, 고른 뒤 확정 |
| 출근 스토리 | 이모지 + 글 상자 | 위쪽 장면 그림/UI + 아래쪽 대화창 |
| 시작 모달 크기 | 680px | 1120×780 고정 (다른 모달은 680px 그대로) |
| `처음부터` 버튼 | 초기화 후 캐릭터 선택 창 | 초기화 후 시작 화면으로 이동 |

---

## 2. 대화 흐름: 요청 → 결과

대화를 시작하기 전부터 작업 폴더에는 시작 화면의 초안이 있었습니다(`experience/views/home.py`, `templates/experience/home.html`, `static/css/home.css`, `experience/urls.py`의 `home/` 경로). 아래 작업은 이 초안을 바탕으로 진행했습니다.

| # | 요청 | 결과 |
|---|---|---|
| 1 | Playwright MCP 연결 | 프로젝트 루트에 `.mcp.json`을 만들었습니다. 개인 개발 환경 설정이라 `.gitignore`에 추가해 커밋되지 않게 했습니다. |
| 2 | 첫 화면을 픽셀 디자인으로 | 시작 화면을 도트 스타일로 다시 만들었습니다. 픽셀 폰트(Galmuri), 모서리가 깎인 픽셀 상자, `PRESS ENTER`, Enter 키로 시작. 처음에는 밤 도시 배경이었습니다. |
| 3 | 밤보다는 출근하는 사람으로 | 배경을 **아침 출근길**로 바꿨습니다. 커피와 가방을 든 주인공이 인도를 걷고, 뒤로 다른 출근자들이 오갑니다. |
| 4 | 스토리를 참고 이미지처럼 위에는 그림, 아래에는 대화로 | 출근 스토리를 **대화창형 모달**로 바꿨습니다. 참고 이미지는 화면 구성만 참고했고, 그림과 캐릭터는 우리 게임 팔레트로 새로 그렸습니다. |
| 5 | 맨 처음 화면이 시작 화면이 아니다 → 리다이렉트로 | `/`는 `/home/`으로 리다이렉트하고, 게임 화면은 `/office/`로 옮겼습니다. |
| 6 | 회사 간판에 "문해전자", 모달을 1000px 넘게 | 첫 장면의 사옥 간판에 "문해전자"를 넣고, 스토리 모달을 1120px로 넓혔습니다. |
| 7 | `처음부터`를 누르면 홈으로 | 초기화한 뒤 시작 화면으로 이동하게 했습니다. |
| 8 | 시작할 때 뜨는 모달만 같은 크기로, 캐릭터 선택을 더 실감나게 | 캐릭터 선택과 스토리 모달을 **1120×780**으로 맞췄습니다(다른 모달은 그대로). 캐릭터 선택 화면을 게임식으로 개편했습니다. |
| 9 | develop과 합칠 때 충돌 확인 방법 | `git merge-tree --write-tree HEAD origin/develop`로 확인하는 방법을 정리했습니다(아래 6장). |
| 10 | 커밋 규칙에 맞게 커밋하고 PR | README의 `<종류>(<범위>): <내용>` 규칙에 맞춰 커밋 3개로 나누고 push했습니다. |

---

## 3. 기능 설명

### 3-1. 시작 화면 (`/home/`)
- **배경**: 캔버스에 그린 아침 출근길 도트 장면입니다. 하늘, 해, 구름, 새, 빌딩, 가로수, 문해전자 사옥이 나옵니다.
- **캐릭터**: 커피와 가방을 든 주인공이 화면 맨 앞 인도를 걸어가고, 뒷줄에서 출근자 3명이 오갑니다.
- **선명한 픽셀**: 화면 크기에 맞춰 작은 해상도로 그린 뒤 정수 배율로 키웁니다.
- **조작**: `게임 시작` 버튼이나 Enter 키로 `/office/`로 이동합니다.
- **움직임 줄이기**: 운영체제에서 애니메이션 줄이기를 켜 두면 배경이 정지 화면으로 나옵니다.
- 파일: `templates/experience/home.html`, `static/css/home.css`, `static/js/home_scene.js`

### 3-2. 캐릭터 선택 (게임 화면 첫 모달)
- **배경과 캐릭터**: 흐리게 처리한 사옥 앞 배경 위에 영자·영철 전신 도트 캐릭터 카드가 나옵니다. 둘 다 사원증을 걸었고, 영자는 다이어리, 영철은 서류가방을 들고 있습니다.
- **카드 반응**: 마우스를 올리거나 고르면 캐릭터가 들썩이며 말풍선으로 한마디를 합니다. 카드에는 성격·각오·준비물 프로필이 나옵니다.
- **확정 방식**: 카드를 누르면 선택만 되고, `○○로 첫 출근하기 ▶` 버튼을 눌러야 시작합니다. 고른 카드를 한 번 더 눌러도 확정됩니다.
- **키보드**: ←/→로 고르고 Enter로 결정합니다.
- 프로필 문구와 대사는 `static/js/office_mail.js`의 `CHARACTER_PROFILES`에서 바꿀 수 있습니다. 화면 연출용 문구이며, 두 캐릭터의 학습 조건은 같습니다.

### 3-3. 출근 스토리 (대화창형 모달)
- **위쪽 장면**: 장면에 맞는 그림이나 UI가 나옵니다.
  - `building`: 문해전자 사옥 외관(간판 "문해전자")
  - `messenger`: 사무실 위에 사내 메신저 창. 회사어(EOD·디벨롭·컨펌·노티)를 노란색으로 강조
  - `office`: 기존 사무실 그림(`drawOfficeScene`)을 그대로 사용. 필요하면 "EOD?" 같은 말풍선을 띄움
- **아래쪽 대화창**: 말하는 사람의 픽셀 초상화(주인공·김 팀장·AI 선배)와 이름표가 나오고, 대사는 한 글자씩 나옵니다.
- **넘기기**: `다음 ▶`을 한 번 누르면 대사가 끝까지 나오고, 다시 누르면 다음 장면으로 넘어갑니다.
- **DAY 1 (5장)**: 사옥 앞 속마음 → 김 팀장 메신저 → 물음표 말풍선 → 김 팀장 소개 → AI 선배 등장.
- **DAY 2~7**: 사무실 그림 위에 내레이션만 나옵니다(초상화 없음).
- 파일: `static/js/story_scene.js`(그림·초상화·전신 캐릭터), `static/js/office_mail.js`(`showScene`), `static/css/office_mail.css`

### 3-4. 시작 모달 크기
- 캐릭터 선택과 스토리 모달에만 `is-story` 클래스를 붙여 **1120×780**으로 고정했습니다. 화면이 작으면 화면에 맞춰 줄어듭니다.
- 상점, 도감, 성장 기록 같은 다른 모달은 기존 680px 그대로입니다.

### 3-5. URL 변경과 `처음부터`
- `/`는 `RedirectView`로 `/home/`에 보냅니다(302, 임시 리다이렉트).
- 게임 화면은 `/office/`입니다. URL 이름 `experience:office_page`는 그대로라서 `{% url %}`로 연결된 곳은 고칠 필요가 없습니다.
- `처음부터`는 확인 창 → 초기화 → `/home/` 이동 순서로 동작합니다. 게임 화면에 `data-home-url`을 넣어 주소를 받아 씁니다.

---

## 4. 팀에 공유할 변경 사항

- **공통 URL**: 게임 화면이 `/` → `/office/`로 이동했습니다. `/`를 게임 주소로 북마크했다면 이제 시작 화면이 열립니다.
- **데이터 형식**: `experience/services/office_mail.py`의 `scenes()` 장면에 아래 필드를 추가했습니다. 기존 `emoji`·`title`·`text`는 그대로입니다.

  | 필드 | 의미 |
  |---|---|
  | `speaker` | 대화창 이름표 (빈 문자열이면 내레이션) |
  | `portrait` | `"me"` 주인공 · `"manager"` 김 팀장 · `"ai"` AI 선배 · `null` 없음 |
  | `art` | `"building"` · `"messenger"` · `"office"` |
  | `bubbles` | 그림 위에 띄울 말풍선 목록 (선택) |
  | `highlight` | 메신저에서 강조할 회사어 목록 (선택) |

- **공용 파일**: `static/js/office_mail.js`, `static/css/office_mail.css`, `templates/experience/office_rpg.html`을 수정했습니다.
- **외부 리소스**: 픽셀 폰트 Galmuri를 jsDelivr CDN(`galmuri@2.40.3`)에서 불러옵니다. CDN이 막힌 환경에서는 기본 폰트로 보입니다.

---

## 5. 바뀐 파일

| 파일 | 상태 | 내용 |
|---|---|---|
| `.gitignore` | 수정 | `.mcp.json` 제외 |
| `README.md` | 수정 | 로컬 실행 주소 안내 갱신 |
| `experience/urls.py` | 수정 | `/` → `/home/` 리다이렉트, 게임 화면 `/office/` |
| `experience/views/home.py` | 추가 | 시작 화면 뷰 |
| `experience/services/office_mail.py` | 수정 | 장면 데이터에 화자·초상화·그림 정보 추가 |
| `experience/tests/test_office_mail.py` | 수정 | URL 이름 기준으로 수정, 리다이렉트 테스트 추가 |
| `templates/experience/home.html` | 추가 | 시작 화면 |
| `templates/experience/office_rpg.html` | 수정 | `story_scene.js`·Galmuri 로드, `data-home-url`, 캐시 버전 |
| `static/css/home.css` | 추가 | 시작 화면 픽셀 스타일 |
| `static/css/office_mail.css` | 수정 | 캐릭터 선택·스토리 모달 스타일 |
| `static/js/home_scene.js` | 추가 | 시작 화면 배경 애니메이션 |
| `static/js/story_scene.js` | 추가 | 사옥 그림, 초상화, 전신 캐릭터 도트 |
| `static/js/office_mail.js` | 수정 | 캐릭터 선택, 대화창형 스토리, `처음부터` 이동 |

기존 사무실 게임 로직, 메일 판정, API 입출력은 바꾸지 않았습니다.

---

## 6. 확인 방법

```bash
python -m pytest -q                      # 24 passed
node --check static/js/office_mail.js
node --check static/js/story_scene.js
node --check static/js/home_scene.js
python manage.py runserver
```

1. http://127.0.0.1:8000/ 접속 → `/home/`으로 이동하는지
2. `게임 시작`(또는 Enter) → 캐릭터 선택 화면
3. ←/→로 고르고 `○○로 첫 출근하기` → 출근 스토리 5장 → 메일 화면이 열리는지
4. `처음부터` → 확인 → `/home/`으로 돌아오는지
5. 모바일 폭(390px)에서도 같은 흐름

Chrome으로 1440px와 390px 화면에서 위 흐름을 확인했습니다.

### develop과 충돌 확인

```bash
git fetch origin
git merge-tree --write-tree HEAD origin/develop   # 해시만 나오면 충돌 없음, CONFLICT 줄이 나오면 충돌
```

push 시점에는 `develop`에 새 커밋이 없어서 충돌이 없었습니다.

---

## 7. 남은 일

- PR 생성: 이 PC에 `gh` CLI가 없어 GitHub 화면에서 `develop` ← `fix/firstpage`로 직접 만들어야 합니다.
- PR의 `관련 요구사항`(F-0XX / S-0XX) 번호를 채워야 합니다.
- 브랜치 규칙상 기능 추가는 `feat/...`이지만, 이 브랜치는 `fix/firstpage`로 만들어져 있습니다. Squash merge라면 PR 제목(`feat(ui): ...`)이 기록에 남습니다.
