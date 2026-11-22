import argparse
import json
from pathlib import Path

from dotenv import load_dotenv

from .agent import OfficeAgent, ROOT
from .client import AgentError, ModelClient
from .simulation import SimulationSession


def main():
    parser = argparse.ArgumentParser(description='회사어 NPC 대화 테스트')
    parser.add_argument('--scenario', type=Path, default=ROOT / 'scenarios/office_language_v1.json')
    parser.add_argument('--mission', default='mission-01')
    parser.add_argument('--npc', choices=['manager', 'coworker', 'department'], default='manager')
    parser.add_argument('--message', help='한 번만 질문하고 JSON 결과 출력')
    parser.add_argument('--state', type=Path, help='임시 서버 상태를 담은 JSON 파일')
    parser.add_argument('--simulate', action='store_true', help='시나리오 공통 상황 Agent의 독립 모의 실행')
    parser.add_argument('--debug', action='store_true', help='도구 호출과 진행 기록 표시')
    args = parser.parse_args()
    if args.simulate and args.state:
        parser.error('--simulate와 --state는 함께 사용할 수 없습니다.')
    load_dotenv(ROOT / '.env')
    try:
        state = json.loads(args.state.read_text(encoding='utf-8-sig')) if args.state else {}
        agent = (SimulationSession(ModelClient.from_env(), args.scenario, args.mission) if args.simulate
                 else OfficeAgent(ModelClient.from_env(), args.scenario, args.mission))
        def respond(text, npc):
            return agent.respond(text, npc) if args.simulate else agent.respond(text, npc, state)
        if args.message:
            print(json.dumps(respond(args.message, args.npc), ensure_ascii=False, indent=2))
            return
        print(agent.mission['message'])
        print('/npc manager|coworker|department 로 역할 전환, /quit 종료')
        print('모의 실행 모드: 실제 외부 발송 없음. /state로 상태 확인' if args.simulate
              else '대화 전용 모드: 행동에 따른 사건까지 시험하려면 --simulate로 실행하세요.')
        npc = args.npc
        while True:
            text = input(f'나 → {npc}: ').strip()
            if text == '/quit':
                break
            if text == '/state' and args.simulate:
                print(json.dumps(agent.state, ensure_ascii=False, indent=2))
                continue
            if text.startswith('/npc '):
                value = text.split(maxsplit=1)[1]
                if value in {'manager', 'coworker', 'department'}:
                    npc = value
                else:
                    print('manager, coworker, department 중 선택하세요.')
                continue
            if not text:
                continue
            try:
                result = respond(text, npc)
                for message in result['messages']:
                    print(f"[{message['npc']}] {message['text']}")
                if args.debug:
                    print('사용 도구:', ', '.join(t['tool'] for t in result['tool_trace']) or '없음')
                if result['proposed_actions']:
                    print('후속 행동 요청:', json.dumps(result['proposed_actions'], ensure_ascii=False))
                if args.debug:
                    for event in result.get('simulated_events', []):
                        print('진행 기록:', event['code'])
            except AgentError as exc:
                print(str(exc))
    except (AgentError, OSError, ValueError) as exc:
        print('실행 실패:', str(exc) if isinstance(exc, AgentError) else '시나리오·상태 JSON 경로와 형식을 확인하세요.')
        raise SystemExit(1)
    except (EOFError, KeyboardInterrupt):
        print('\n대화를 종료합니다.')


if __name__ == '__main__':
    main()
