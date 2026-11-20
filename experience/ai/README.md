# 회사어·업무 맥락 학습 AI Agent

사회초년생이 가상 회사의 낯선 표현과 업무 소통을 경험하도록 돕습니다. 웹 게임에서는 팀장 메신저의 자유 질문을 OfficeAgent가 처리합니다. 서버는 현재 메일 미션과 최근 대화, 발송 기록을 전달합니다. 발송 완료 보고와 다음 미션 진행은 Django가 검증합니다. 독립 실행 모드에서는 업무 요청자·동료·상대방의 대화를 시험할 수 있습니다.

## 실행

저장소 루트에서 기존 가상환경의 Python을 사용합니다.

```powershell
./venv/Scripts/python.exe -m experience.ai --simulate
./venv/Scripts/python.exe -m experience.ai --simulate --mission d6-02
./venv/Scripts/python.exe -m experience.ai --simulate --mission d2-02 --debug
./venv/Scripts/python.exe -m unittest experience.ai.test_agent experience.ai.test_simulation
```

`--simulate`는 공통 상황 Agent입니다. 현재 시나리오 파일의 미션 ID를 모두 불러올 수 있으며 미션별 Python 분기는 없습니다. 모든 미션의 자유 대화 품질을 보증한다는 뜻은 아닙니다. `--simulate`를 생략하면 이전 대화·조회 전용 OfficeAgent가 동작합니다.

- `/npc manager|coworker|department`: 말을 걸 상대 변경
- `/state`: 모의 상태·기록 확인 (`--simulate`에서 사용)
- `/quit`: 종료
- `--debug`: 도구 선택·진행 기록 표시
- `--message "..."`: 한 번 호출하고 JSON 출력

manager는 시나리오의 업무 요청자입니다. 실제 이름은 speaker를 사용하므로 직급이 항상 팀장은 아닙니다. department는 다른 부서뿐 아니라 고객사·메일 수신자도 표현하는 임시 역할입니다. 프로세스를 종료하면 상태가 사라집니다. 실제 파일·이메일·메신저 발송은 없습니다.

## 동작 구조

사용자 발언 → 모델의 행동 해석·도구 선택 → Python의 검증·모의 실행 → 실행 결과를 모델에 전달 → 추가 조회·NPC 문의·상황 평가 → NPC 대사 반환 순서입니다. 필요한 단계는 반복하고 한 턴은 최대 9회 왕복으로 제한합니다.

모델이 선택하는 공통 도구:

| 도구 | 역할 |
| --- | --- |
| observe_context | NPC가 아는 시나리오 조건과 진행 기록 조회 |
| lookup_term | 현재 미션의 검수된 용어 조회 |
| record_user_action | 소통·작업 수정·검토 요청·계획·보류·문제 보고·정정 기록 |
| assess_situation | 실제 기록과 조회한 근거를 연결한 상황 해석 |
| consult_npc | NPC 간 질문 전달과 상대방이 아는 정보 조회 |
| review_work | 요청된 작업을 시나리오 범위와 비교한 모의 검토 |

특정 문장·부서·목적/일정 필드로 분기하지 않습니다. 업무 조건은 현재 미션의 message/clarifications에서 조회합니다. 실제 행동은 기록만 하고 끝내지 않고 근거를 읽어 평가하거나 요청된 작업을 검토해야 합니다. 상대방에게 전달된 행동이 조건과 충돌하면 NPC 간 확인 과정을 요구합니다. 정상 소통·질문·계획·보류에 매번 갈등을 만들지는 않습니다.

검토는 실제 작성 내용이 있어야 하고 요청자 범위 근거를 조회해야 합니다. 승인/수정 필요/정보 부족은 모델의 모의 판단이며 실무 품질 인증이 아닙니다. 수정하면 이전 버전의 검토는 해제됩니다. 전달 기록만으로 문서·승인을 생성하지 않습니다. 기존 소통을 정정해도 과거 기록은 유지합니다. 미래 시각 도달, 실제 외부 작업, 최종 학습 점수·미션 완료 판정은 구현하지 않았습니다.

## 상태와 NPC 정보

SimulationSession.state에는 work(내용·버전·검토), pending_review, latest_plan, events, assessments가 있습니다. 이벤트는 최근 100개를 유지하고 모델에는 요약한 최근 문맥을 전달합니다. 전체 이벤트가 필요하면 추후 저장소를 연결해야 합니다.

요청자 조회는 시나리오의 상세 조건을 제공합니다. 동료·상대방 조회는 업무 원문과 자신에게 전달된 기록을 제공합니다. 진행 모델은 전체 상황을 조율하되 NPC 대사는 그 역할이 확인한 정보에 맞춰 생성하도록 지시합니다. 동일 모델이므로 대사의 정보 경계는 모델 준수와 평가에 의존하며, 완전한 접근 격리를 보장하지 않습니다.

assessments는 provenance=model_interpretation으로 저장해 관찰 사실과 구분합니다. 근거 ID·원문 인용·행동 수신자·작업 버전·도구 인자는 Python이 검증합니다. 근거와 자유 대사의 의미 일치, 질문/행동의 구분, 평가의 정확성은 모델 품질에 영향을 받습니다. 등록된 도구로 표현할 수 없는 실제 작업은 완료했다고 하지 않고 확인·기록·질문 범위에서 처리해야 합니다.

## AI 호출 설정

manage.py 옆 .env의 GMS_KEY를 사용합니다. 기본 모델은 gpt-4.1-mini이며 GMS의 OpenAI Chat Completions API를 호출합니다. GMS_BASE_URL과 GMS_MODEL을 설정하면 기본값을 변경할 수 있습니다. 키를 출력하거나 Git에 올리지 않습니다. 아래 공통 변수에 API 키를 설정하면 우선 적용됩니다.

```dotenv
AI_API_KEY=
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4.1-mini
```

Python 표준 라이브러리와 기존 python-dotenv를 사용합니다. 추가 의존성은 없습니다.

## 추후 병합할 호출 계약

```python
from experience.ai.simulation import SimulationSession

session = SimulationSession(client, scenario_path=None, mission_id='mission-01')
result = session.respond(text='...', npc='manager')
```

결과는 messages, focus, evidence_ids, proposed_actions(모의 모드에서는 빈 배열), mission_id, tool_trace, simulated_events, simulation_state입니다. 최종 응답 검증까지 성공한 경우에만 해당 턴의 상태·대화를 반영합니다. 호출자는 세션별 인스턴스를 구분해야 하며 동시 호출은 지원하지 않습니다. 이 모의 실행기 대신 서버 실행 결과를 연결하는 것은 추후 팀 통합 작업입니다.

용어 질문·계획·보류처럼 NPC 간 사건이 없는 턴은 사용자가 말 건 NPC가 먼저 답합니다. 다른 역할로 답하거나 형식·근거가 잘못되면 한 번 수정을 요청합니다. 이때 기대하는 NPC와 실제 반환된 NPC를 명시해, 내용은 맞지만 답변 역할만 잘못된 응답도 올바르게 수정하도록 합니다. 재검증까지 실패하면 해당 턴은 반영하지 않습니다.

## 확인할 대화

- 첫 미션: 5시 제출 계획 → 보류 의사 → 개발팀에 알렸다는 행동
- d2-02: 외부 참석자 주소를 CC에 넣었다는 행동
- d6-02: 펜딩 상태에서 고객사에 확정 안내했다는 행동
- 용어 질문, 부정·가정, 자료에 없는 규정, 정상 소통도 함께 검증

JSON 선택지·추천 답안·후속 정답 해설은 모델에 주지 않습니다. 현재 데이터가 작아 검수된 미션 JSON을 직접 조회하며 별도 벡터 DB는 사용하지 않습니다. 전화번호·이메일 패턴을 가리지만 모든 개인정보를 탐지하지는 않습니다. 테스트에는 실제 개인정보를 넣지 않습니다.
