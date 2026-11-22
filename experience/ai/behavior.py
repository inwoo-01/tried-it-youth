"""Shared behavior instructions for every AI role and generation stage."""

from pathlib import Path


POLICY_PATH = Path(__file__).parent / 'prompts/behavior_rules.txt'
NPC_ROLES_PATH = Path(__file__).parent / 'prompts/npc_roles.txt'


def with_npc_roles(role_instructions):
    return role_instructions + '\n\n' + NPC_ROLES_PATH.read_text(encoding='utf-8-sig').strip()


def with_behavior_rules(role_instructions):
    rules = POLICY_PATH.read_text(encoding='utf-8-sig').strip()
    return (rules + '\n\n[개별 역할과 응답 형식]\n' + role_instructions
            + '\n\n위 공통 행동 규칙은 모든 역할·평가·회신에 적용합니다. '
              '안전한 안내도 해당 역할의 JSON/도구 응답 규격을 지키세요.')
