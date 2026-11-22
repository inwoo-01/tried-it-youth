# 메일 게임: 검토·승인·부서 전달·노티 완료

현재 웹 게임의 계약입니다. 이전의 ‘팀장에게 성공 메일 한 통을 보내면 완료’ 흐름을 아래 절차로 확장했습니다.

시간 시스템 추가: 출근 09:00·퇴근 18:00, 업무 3개 동시 배정과 자유 선택, 행동별 시간 소비와 퇴근 정산을 적용했습니다. 기존 버전·승인·부서 수신 조건은 유지합니다. 세부 시간·마감·미완료 규칙은 [게임 시간 시스템](time-system.md)을 참고합니다.

## 사용자 흐름

1. 출근 이야기가 끝나면 사내 메신저에 오늘 업무 세 건이 도착합니다. 상단에서 업무를 고를 수 있습니다. ‘업무 지시 확인’은 해당 메시지의 읽음 상태를 바꾸며, 메일 작성과 발송은 이 버튼을 누르기 전에도 가능합니다.
2. 사내 메신저에서 담당자에게 업무 관련 질문을 보내거나 AI 선배에게 회사어를 물어봅니다.
3. 메신저에서 ‘팀장에게 검토 요청’을 눌러 자료를 첨부하고 검토용 제목과 본문을 작성해 보냅니다.
4. 보완 요청을 받으면 메일쓰기에서 내용을 수정해 다시 검토를 요청합니다.
5. 승인 안내에서 보내기 버튼을 누르면 승인된 파일이 첨부됩니다. 부서에 맞는 제목과 본문을 작성하고, 업무 지시에 나온 사람을 참조(CC)에 추가해 보냅니다.
6. 발송 후 수신자의 메신저 대화에서 메일 수신 확인과 회신을 확인합니다. 보낸 메일은 보낸편지함에 남습니다.
7. 정상 수신 후 메신저의 ‘팀장에게 완료 보고’를 누릅니다.
8. 서버에서 완료를 확인하면 다음 업무로 이동합니다.

DAY 1~7의 각 업무에는 자료함 파일이 있습니다. 첨부와 참조는 업무에 따라 필수이거나 선택 사항이며, 검토가 필요 없는 업무는 수신인에게 바로 보냅니다. 자료함에서 초안·수정본·최종본을 비교하고, 보낸편지함에서는 발송 당시 첨부파일을 열거나 내려받을 수 있습니다.

| 날짜 | 달라지는 점 |
|---|---|
| DAY 1 | 금일·익일을 쉬운 말로 바꾸고, 받는 사람과 참조자의 역할을 구분 |
| DAY 2 | FYI·리마인드·펜딩·팔로업을 실제 행동과 대상 조건에 연결 |
| DAY 3 | 자료를 대조해 안건, 실행 담당과 최종 책임, 할 일과 기한을 추출 |
| DAY 4 | 피드백을 읽고 바꿀 부분과 유지할 부분을 구분 |
| DAY 5 | 반려 사유, 상신 경로, 전결의 범위와 예외를 해석 |
| DAY 6 | 검토 마감과 첫 공유 시각을 구분하고 문제의 영향과 요청할 결정을 정리 |
| DAY 7 | 확정·미확정 정보를 분리하고, 승인과 보고 조건을 여러 수신자에 맞춰 전달 |

| 부서 피드백 | 다음 행동 |
|---|---|
| wrong_recipient | 지시의 전달 대상을 확인하고 수신처를 다시 선택해 재발송 |
| missing_cc | 메신저 회신을 보고 필수 참조자를 추가해 같은 결과물 버전으로 재발송 |
| attachment_required | 업무 지시에 맞는 파일을 자료함에서 고르고 다시 승인받아 재발송 |
| revision_required | 보완 의견에 따라 수정한 내용으로 다시 검토 요청 후 재발송 |
| approval_required | 현재 버전을 팀장에게 검토받은 뒤 재발송 |
| needs_information | 필요한 정보를 확인하고 보완 |
| accepted | 팀장에게 노티 완료 보고 |
| error | 발송 시도는 기록됐으나 회신 생성 실패. 같은 발송 ID로 회신 재시도 |

승인 전 전달도 학습 시도로 기록하고 승인 미확인 회신을 제공합니다. 다른 부서로 보낸 것을 자동으로 올바른 부서로 변경하지 않습니다. 시도 기록과 정상 완료를 구분합니다.

## 코드와 데이터의 책임

| 파일 | 역할 |
|---|---|
| `scenarios/office_mail_v1.json` | 7일·21개 미션, 회사어, 미션별 workflow 기준 |
| `experience/services/office_mail.py` | 기존 게임·세션, 요청 검증, 미션·DAY·보상·상담, 동시 갱신 방지 |
| `experience/services/office_workflow.py` | 결과물 버전·검토·전달·회신·최종 보고와 완료 조건 |
| `experience/services/workflow_ai.py` | 시연/실제 AI 검토 어댑터 |
| `experience/ai/recipient_feedback.py` | 실제 AI의 구조화된 결과물 평가·수신 부서 회신 생성 |
| `static/js/office_mail.js` | 메일쓰기·받은편지함·보낸편지함·상담·업무 회신 |
| `templates/experience/mail_workspace.html` | 전체 화면 메일, 업무 카드와 퇴근 정산 메뉴 |
| `experience/tests/test_office_workflow.py` | 승인·버전·수신·보고, 위조·중복·재시도·오래된 응답 통합 테스트 |

미션의 `workflow`는 `reviewer`, `approval_required`, `recipients`, `requirements`를 가집니다. 평가 기준은 ID·설명을 가진 서버 전용 목록입니다. 현재 기준은 기존 시나리오의 모범 해석에서 가져왔으며, 시연은 기존 동의어 묶음으로 판정합니다. 실제 업무 품질 인증이 아니며, 결과물형 콘텐츠를 늘릴 때는 해당 지시와 평가 기준도 함께 검수합니다.

검토자는 현재 김 팀장이고 최종 수신자는 미션마다 다릅니다. 기존 수신자가 팀장이던 미션은 마케팅팀으로 지정했습니다. 다른 미션은 기존 대상(최 대리·유 부장·마케팅팀·인사·총무팀)을 유지합니다. 지시 메시지에 검토자와 최종 전달 대상을 안내합니다. 화면에서 수신인을 자동 선택하거나 자동 수정하지 않습니다.

## 저장 구조와 완료 조건

Django DB 세션의 `office_mail_game_v1`을 사용합니다. 별도 모델·마이그레이션은 추가하지 않았습니다. 기존 `office_language_game_v2` 등 이전 게임 세션은 변경하지 않습니다.

`workflows[mission_id]`에 다음을 저장합니다.

- `versions`: 버전 번호·검토용 제목·본문·첨부 ID·저장 시각. 승인받은 첨부파일로 부서에 보내는 메일의 제목과 본문은 발송 기록에 따로 남습니다.
- `reviews`: 검토 ID·대상 버전·approved/needs_revision/uncertain/error·보완 의견·시각.
- `deliveries`: 발송 ID·중복 방지 요청 ID·대상 버전·실제 수신자·회신 상태·후속 행동·이벤트 키.
- `report`: 최종 보고가 가리키는 버전·정상 수신 발송 ID·시각.

검토 요청은 제목·본문·첨부파일을 저장합니다. 부서에 승인된 첨부파일을 그대로 보내면 제목과 본문을 바꿔도 승인이 유지됩니다. 첨부파일을 바꾸면 다시 검토받아야 합니다. 완료 보고는 해당 업무의 승인과 정상 수신 기록에 연결됩니다.

세션 `revision`은 동시 요청 검사용이고, 결과물 `work_version`은 내용 버전입니다. 둘은 별개입니다. 내용을 수정하면 과거 승인·정상 수신 기록을 삭제하지 않고, 현재 버전의 승인으로 인정하지 않습니다.

완료는 같은 미션에서 **현재 버전의 승인 + 현재 버전 최신 전달의 정상 수신 + 그 발송 ID를 가리키는 최종 보고**가 있어야 합니다. 단순한 AI 대사·메일 success·과거 버전 승인·이전 정상 수신만으로 완료되지 않습니다. 보고 완료 후 결과물 수정은 막고 다음 업무로 진행시킵니다.

이전 세션의 메일·학습·DAY·구매·지급 기록은 보존합니다. 과거 성공 메일을 현재 결과물의 승인으로 자동 변환하지 않습니다. 진행 중 미션은 새 흐름으로 작성해야 하고, 이미 끝낸 DAY의 기록·보상은 유지합니다.

## API

기존 경로를 유지합니다.

- `GET /office/api/mail/state/`: 전체 공개 상태, Cache-Control: no-store.
- `POST /office/api/mail/action/`: JSON, CSRF 쿠키/헤더, 현재 `revision` 필요.
- 업무 행동은 현재 `mission_id`도 필요합니다. 버전을 사용하는 행동은 정수 `work_version`이 필요합니다.
- 상태 불일치는 409, 입력 오류는 400입니다. 프론트는 실패 요청을 자동 재실행하지 않습니다.

| action | 추가 입력 | 동작 |
|---|---|---|
| select_task | mission_id, target_mission_id | 오늘 배정된 업무 중 선택. 시간 소비 없음 |
| end_day | mission_id | 남은 시간을 보내 18:00 퇴근 정산. 미완료로도 다음 날 진행 가능 |
| send_mail | mission_id, work_version, recipient, subject, body, request_id, cc(선택), attachment_id(선택) | 결과물 검토 또는 부서 전달을 처리하고 sent_id 반환. cc는 주소록 ID 목록, attachment_id는 해당 업무 자료함의 파일 ID |
| save_work | mission_id, work_version, subject, body | 결과물 저장. 최초 work_version은 0, 제목 100자·본문 8~4000자 |
| request_review | mission_id, work_version | 현재 버전 검토. 승인 전 요청 가능. 동일 버전의 완료된 검토는 재사용 |
| send | mission_id, work_version, recipient, request_id, cc(선택) | 저장된 버전을 선택한 주소록 수신자에게 전달하고 부서 메신저 회신 생성 |
| retry_delivery | mission_id, work_version, delivery_id | 회신 생성에 실패한 동일 발송 건 재시도. 과거 버전·다른 미션은 거절 |
| report_sent | mission_id, work_version | 현재 승인 버전의 부서 정상 수신 확인 후 팀장에게 노티 완료 보고 |
| next | mission_id | 현재 업무 완료 확인 후 남은 업무로 전환. 업무 3개 완료 또는 18:00에 퇴근 정산·100G 한 번 지급 |
| choose_character / finish_intro | gender / 없음 | 캐릭터 선택·출근 스토리 |
| read / ask / undo | mail_id / question / mission_id | 읽음·선배 상담·기존 기록을 보존한 재작성 |
| read_receipts | mission_id, peer(선택) | 현재 업무의 해당 대화 회신을 읽음 처리. 시간 소비 없음 |
| chat | mission_id, peer, text | 선택한 직원에게 220자 이내의 메시지를 보내고 답장을 대화에 저장 |
| next_day / graduate | 없음 | 완료 수와 관계없이 퇴근 정산 후 다음 출근·DAY 7 졸업 |
| buy / preview_day / reset | item_id / day / 없음 | 꾸미기·기록을 보존한 DAY 체험·메일 게임 초기화 |
| move | path | WASD 이동. [공간 문서](office-space.md) 참고 |

`send`의 subject/body/approved/expected_recipients 등은 판정에 사용하지 않습니다. 저장된 결과물과 시나리오·승인 기록으로 AI 입력을 조립합니다. `request_id`는 클라이언트가 생성한 8~100자 문자열이며, 같은 ID의 동일 버전·수신자 요청은 중복 발송하지 않습니다. 다른 내용으로 같은 ID를 재사용하면 409입니다.

응답은 전체 스냅샷이며 `workflow`에는 현재 단계·저장본·승인 버전·검토·전달·보고·허용 행동·각 이력이 있습니다. `workflow_history`는 이전 업무의 작성·검토·전달·보고 기록이며 성장 기록과 텍스트 저장에도 포함합니다. UI는 `allowed_actions`로 버튼을 표시하지만 서버도 동일 규칙을 검증합니다. 평가 정답인 must/model/requirements는 공개 스냅샷에 넣지 않습니다.

검토·부서 AI 실패는 HTTP 200의 저장된 `error` 상태와 `operation_error` 안내로 반환합니다. 실패한 전달은 `dispatch_status=recorded`, `feedback_status=error`로 구분하며 실제 부서 회신은 생성하지 않습니다. 성공 재시도는 같은 발송 건을 갱신하고 `feedback_status=received`로 만듭니다. 상담의 기존 AI 오류는 503을 유지합니다.

팀장 검토 결과와 부서 회신은 메신저에 기록합니다. 부서 회신은 `sender.id/name`, mission_id, submission_id/delivery_id, version, status, next_action, event_key를 포함합니다. 보낸편지함에는 메일쓰기로 보낸 검토 요청과 결과물이 남습니다. 기존 세션의 업무 지시는 읽음 상태를 유지한 채 메신저로 이동합니다.

## AI 연결

기본 설정은 외부 요청 없는 `DemoWorkflowAI`입니다. 실제 모델을 사용할 때는 서버 .env에 다음을 설정하고 재시작합니다.

```dotenv
OFFICE_WORKFLOW_AI_BACKEND=experience.services.workflow_ai.ModelWorkflowAI
```

기존 `experience.ai.client.ModelClient`가 GMS 또는 AI_API_KEY/AI_BASE_URL/AI_MODEL 환경변수를 읽습니다. 키는 서버에서만 사용합니다. 실제 모델 호출은 별도 사용량이 발생합니다.

두 모드의 어댑터는 `mode`, `label`, `review(context)`, `recipient(context)`를 제공합니다.

- review: approved/needs_revision/uncertain 및 reply. 검토 입력의 expected_recipients는 검토자이고 approval.required는 false여서 ‘승인 전 검토 요청’을 잘못 거절하지 않습니다.
- recipient: accepted/wrong_recipient/revision_required/approval_required/needs_information 및 reply. 실제 모델 모드는 `RecipientFeedbackAgent.reply(context)`를 사용합니다.
- 공통 context: mission_id, instruction, 실제 recipient, 서버 expected_recipients, submission(id/version/subject/body/artifact_text), 승인 기록, 평가 기준.
- 시연 전용 keyword_groups는 어댑터에 전달하지만 실제 모델은 recipient_feedback.prepare()의 허용 필드만 모델에 보냅니다.
- 서버가 수신처·현재 승인 여부를 재검증하므로 AI가 잘못 accepted를 반환해도 통과하지 못합니다.
- 독립 모의 도구 `simulation.review_work`를 웹 승인 API로 사용하지 않습니다. 웹 검토는 위 어댑터 계약으로 분리했습니다.

선배 상담의 `DemoMailAI.coach(context)`와 기존 교체 지점 `OFFICE_MAIL_AI_BACKEND`는 유지합니다. 기존 `reply(context)` 인터페이스는 호환용으로 남아 있으나 새 send 경로의 검토·부서 평가는 workflow 어댑터를 사용합니다.

## 중복·오래된 응답·검증

같은 결과물 버전의 완료된 검토를 중복 생성하지 않고, 발송 request_id와 서버가 만든 event_key로 중복 발송과 회신를 막습니다. AI가 반환한 event_key를 상태 식별자로 신뢰하지 않습니다.

DB 세션의 revision과 기존 session_data를 비교해 조건부 갱신합니다. AI 대기 중 다른 탭이 내용을 저장하거나 미션을 바꾸면 늦은 응답은 409로 거절되어 최신 세션을 덮어쓰지 않습니다. Django 기본 DB 세션을 전제로 하며 세션 엔진을 바꿀 때는 같은 조건부 갱신을 다시 구현해야 합니다. 장기 운영 시 결과물·승인·발송을 별도 DB 모델로 옮기는 것이 적합합니다.

```powershell
python manage.py check
python -m pytest -q
node --check static/js/office_mail.js
node --test experience/tests/office_world.test.cjs
```

workflow 도입 당시 검증(시간 도입 전): Python 105개 및 6개 subtest, Node 7개 통과. 21개 미션·보상·상점·졸업·이전 세션 보존, 버전 승인 무효화·오발송·부서 보완/정보 부족·보고 차단·재시도·중복·동시 갱신·검토 오류 복구·승인 불필요 업무·이전 업무 이력 복원을 확인했습니다. 실제 AI 어댑터 연결 규격은 모의 응답으로 검증했으며 외부 GMS/OpenAI 유료 호출은 이번 검증에 포함하지 않았습니다. 최신 시간 시스템 포함 검증은 [시간 문서](time-system.md#검증)를 참고합니다.

Edge에서 1440×1000·390×844로 저장·보완·재승인·오발송·부서 대화·정상 수신·최종 보고·다음 미션을 확인했습니다. 버튼 중복 클릭 방지와 네트워크 오류 후 작성 내용 유지도 확인했습니다. 임시 DB·브라우저 프로필을 사용했고 실제 모바일 기기 조작은 별도 확인이 필요합니다.

AI 활용: Codex가 서버 상태 전이·버전별 검토·어댑터 연결·화면·회귀 테스트를 작성하고 로컬 검증했습니다. 실제 업무 시나리오의 평가 기준과 전달 대상은 팀의 콘텐츠 검수가 필요합니다.
