import type { SecurityTier } from '../../types/tools';
import type { SkillId } from '../../types/skills';

export function requiresExplicitConfirmation(
  securityTier: SecurityTier,
  isConfirmedByUser: boolean,
): boolean {
  return securityTier >= 3 && !isConfirmedByUser;
}

const DESTRUCTIVE_SKILL_ACTIONS: Partial<Record<SkillId, string[]>> = {
  notes: ['delete'],
  tasks: ['delete'],
  reminders: ['cancel'],
  personal_memory: ['delete', 'clear_all'],
  calendar: ['delete'],
};

export function requiresSkillActionConfirmation(
  skillId: SkillId,
  action: string,
  securityTier: SecurityTier,
  isConfirmedByUser: boolean,
): boolean {
  return !isConfirmedByUser && (
    requiresExplicitConfirmation(securityTier, false) ||
    (DESTRUCTIVE_SKILL_ACTIONS[skillId]?.includes(action) ?? false)
  );
}

export function shouldRequireActionConfirmation(
  riskLevel: 'low' | 'medium' | 'high',
  requiresConfirmation: boolean,
  appPermission: 'FULL' | 'CONFIRM' | 'BLOCKED',
  securityTier?: SecurityTier,
): boolean {
  if (riskLevel === 'high' || (securityTier !== undefined && securityTier >= 3)) {
    return true; // Tier 3 & 4 or high-risk actions ALWAYS require explicit physical confirmation
  }
  if (appPermission === 'BLOCKED') {
    return false;
  }
  if (appPermission === 'CONFIRM') {
    return true;
  }
  if (appPermission === 'FULL') {
    return false;
  }
  return requiresConfirmation;
}

export function classifyConfirmationReply(input: string): 'confirm' | 'cancel' | null {
  const normalized = input.trim().toLowerCase().replace(/[.,!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (
    /^(?:yes|yeah|yep|sure|confirm|confirmed|do it|go ahead|send it|proceed)(?: please| it| that)?$/.test(normalized) ||
    /^(?:yes|yeah|yep)\s+(?:please|confirm|do it|go ahead|proceed)(?: it| that)?$/.test(normalized)
  ) {
    return 'confirm';
  }
  if (
    /^(?:no|nope|cancel|stop|never mind|nevermind|don't|do not)(?: please| it| that)?$/.test(normalized) ||
    /^(?:no|nope)\s+(?:cancel|stop|never mind|don't)(?: it| that)?$/.test(normalized)
  ) {
    return 'cancel';
  }
  return null;
}
