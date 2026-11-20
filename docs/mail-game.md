# 문해메일 전환과 AI 연결 계약

사용자가 선택한 범위: 기존 Canvas 사무실·색상·상점·100G 보상을 유지하고, 참고 HTML의
메일 화면과 게임 동작을 적용한다. HTML과 동일하게 수신인을 안내·자동 선택하고,
한 미션은 메일 발송과 직원 회신 확인으로 진행한다. 여러 직원과 이어지는 미션은 이번 범위에 넣지 않는다.

## 유지한 파일과 추가한 파일

- `experience/services/office_game.py`, `experience/views/office_rpg.py`, 기존 시나리오,
  `static/js/office_rpg.js`, 공용 `api.js`, `base.html`, 설정·의존성은 수정하지 않았다.
- `experience/urls.py`에 메일 API 두 개만 추가했다. 기존 API 계약은 유지된다.
- `templates/experience/office_rpg.html`은 기존 사무실을 유지하며 메일 전용 CSS/JS와 부분 템플릿을 불러온다.
- `static/js/office_scene.js`는 기존 `drawOffice()` 그림을 새 화면에서도 사용하도록 분리한 렌더러다.
  과거 화면 스크립트는 그대로 보존하므로 두 렌더러를 변경할 때 디자인 일치 여부를 확인한다.
- `scenarios/office_mail_v1.json`: 참고 HTML에서 옮긴 7일·21개 미션과 회사어 사전.
- `experience/services/office_mail.py`: 상태·메일·회신·진도·UNDO·상점·일급·졸업식.
- `experience/services/mail_ai.py`: 실제 AI 미연결을 표시하는 규칙 기반 시연 어댑터.
- `static/js/office_mail.js`, `static/css/office_mail.css`, `templates/experience/mail_workspace.html`: 새 UI.

## 데이터 흐름

브라우저 `fetch` / 공용 `apiPost()` → `experience/urls.py` → `views/office_mail.py`
→ `services/office_mail.py` → AI 어댑터 / Django Session → JSON → 화면 갱신.

메일 게임은 `office_mail_game_v1` 세션 키를 사용한다. 이전 `office_language_game_v2`와 v1 키를
읽거나 덮어쓰지 않는다. 새 게임 초기화도 메일 세션만 초기화한다. 과거 진도를 새 미션 완료로 자동 변환하지 않는다.
현재 브라우저의 익명 세션이므로 쿠키 삭제·세션 만료 뒤 복구와 다른 기기 이어하기는 제공하지 않는다.
이번에는 모델·마이그레이션을 추가하지 않는다. 대화량이 늘면 메일·상담 이력을 DB로 옮기는 것이 적합하다.

## HTTP API

사무실 이동·휴식 확장으로 같은 action API에 `move`, `visit`, `rest`가 추가되었습니다.
스냅샷은 `office_map`과 위치·방문·휴식·가상 스트레스 상태도 제공합니다.
요청 검증과 세션 구조는 [공간 시스템 개발 안내](office-space.md)를 참고합니다.

- `GET /office/api/mail/state/`: 공개 스냅샷. 사용자별 응답이므로 `Cache-Control: no-store`.
- `POST /office/api/mail/action/`: JSON + 기존 CSRF 쿠키/헤더. `action`과 현재 `revision` 필수.
- `send`, `undo`, `next`에는 현재 `mission_id`도 필수. 오래된 화면에서 다른 업무를 진행시키지 않도록 검사한다.
- 응답은 갱신된 전체 스냅샷이며, `send`는 새 회신의 `reply_id`도 포함한다.
- 상태 불일치 409, 입력 오류 400, AI 실패/출력 형식 오류 503. 프론트는 실패 시 전송을 자동 재실행하지 않고 초안을 보존한다.

| action | 추가 입력 | 동작 |
|---|---|---|
| choose_character | gender: female / male | 주인공 선택 |
| finish_intro | 없음 | 출근 컷신 완료·현재 지시 메일 1회 발행 |
| read | mail_id | 받은 메일 읽음 처리 |
| send | mission_id, recipient, subject, body | 사용자 메일과 직원 회신을 함께 저장 |
| ask | question | 선택적 선배 상담·회사어 학습 기록 |
| undo | mission_id | 이전 메일·회신을 보존한 재작성 기록 |
| next | mission_id | 마지막 시도가 성공한 미션만 진행·하루 종료 시 100G 1회 지급 |
| next_day | 없음 | 하루 종료 후 다음 출근 |
| graduate | 없음 | DAY 7 종료 후 수료·선배 작별 |
| buy | item_id | 서버 가격으로 잔액 검증·구매 |
| preview_day | day: 1~7 | HTML의 팀원용 빠른 체험. 기록을 보존하며 현재 DAY를 변경 |
| reset | 없음 | 메일 게임 초기화 |

스냅샷의 `mission`에는 id/from/to/task/terms만 포함한다. HTML에서 선택한 수신인 안내는 제공하되,
채점 동의어 `must`, 모범 해석 `model`, 실패 문구 `mistake`는 미리 전달하지 않는다.
메일에는 id/kind/folder/from/to/subject/body/day/mission_id/read/at가 있다.
발송·회신에는 success/assisted가 추가되고, 회신은 in_reply_to로 원문을 가리킨다.
성장 기록은 상담 횟수만으로 능력을 점수화하지 않는다.

## AI 개발자용 교체 지점

`DemoMailAI` 대신 같은 인터페이스의 클래스를 구현한다. Django 설정에 다음 dotted path를
지정하면 된다. 기본 동작을 위해 지금 설정 파일을 바꿀 필요는 없다.

```python
OFFICE_MAIL_AI_BACKEND = "experience.ai.mail_adapter.MailAI"
```

클래스 속성 `mode` (`demo` 또는 `ai`)와 `label`(화면용 설명)을 제공한다.

```python
class MailAI:
    mode = "ai"
    label = "AI 선배·직원 응답"

    def coach(self, context):
        # return {"reply": str, "learned_terms": list[str]}
        ...

    def reply(self, context):
        # return {"reply": str, "understood": bool}
        ...
```

두 메서드 모두 서버 전용 context를 받는다:

- `day`, `mission_index`, `character`
- `mission`: 시나리오 전체 데이터(지시·대상·용어·학습 기준 포함)
- `recipient`: coach에는 미션 대상, reply에는 실제 선택한 수신인
- `terms`: 회사어 사전
- `questions`: 이전 선배 상담
- `history`: 지시·사용자 발송·직원 회신 내역
- `learned_terms`: 지금까지 질문한 표현
- coach에만 `question`; reply에만 `mail` (`recipient`, `subject`, `body`)

`reply`의 understood는 의미 이해에 관한 AI 제안이며 수신인 검증과 다음 단계 허용은 서버가 한다.
잘못된 수신인은 서버가 회신을 만들고 실패로 처리한다. 모델이 DAY·잔액·수료 여부를 지정할 수 없다.
AI 출력이 유효하지 않거나 호출이 실패하면 사용자 메일도 부분 저장하지 않는다.
통신 제한 시간·재시도·제공사 SDK·키 관리는 AI 어댑터 내부에서 구현한다.
선배는 완성 메일을 대신 써주지 않고, 직원은 시나리오의 사실을 지키며 인격 비하 없이 반응해야 한다.

개발 충돌을 줄이려면 AI 담당자는 `experience/ai/` 아래 자기 어댑터와 테스트를 추가하고,
기존 `office_game.py`나 새 메일 서비스의 진행 로직 대신 이 계약을 연결한다.
의미 평가 모델이 연결되기 전 시연은 HTML과 같은 단순 동의어 검색이므로 부정문·문맥을 정확히 평가하지 못한다.

## 확인

현재 로컬 설정이 `DEBUG=False`이면 일반 개발 서버는 정적 파일을 제공하지 않는다.
로컬 화면 확인에는 `python manage.py runserver --insecure`를 사용한다. 배포 설정은 이번에 변경하지 않았다.

```text
python manage.py check
python -m pytest experience/tests/test_office_mail.py -q
node --check static/js/office_mail.js
node --check static/js/office_scene.js
```

자동 테스트는 21개 미션·보상·졸업, 수신인 오류·재도전, 이력 보존, 선배 도움 선택,
세션 분리, 기존 API 보존, CSRF·요청 검증, AI 실패 시 부분 저장 방지를 확인한다.
브라우저에서는 주인공 선택, 컷신, 읽음 알림, 초안 상태로 선배 왕복, 메일 발송·회신 읽기,
UNDO 비교, 모바일 메일 배치, 상점 소품 표시, 마지막 작별과 이전 이력 열람을 확인한다.

이번 검증: pytest 23개 통과, Django 기본 점검·두 JS 파일 문법 검사 통과.
Chrome 브라우저에서 21개 미션 완주·잘못된 수신인 후 재전송·초안 유지·상점·졸업·새로고침 복원을 확인했다.
사무실 버튼은 1440/768/390/320px에서 겹치지 않으며, 390px 메일 화면의 가로 넘침도 없었다.
