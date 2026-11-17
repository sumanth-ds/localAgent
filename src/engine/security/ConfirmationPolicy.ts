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
  const confirmPatterns = [
    /^(?:yes|yeah|yep|sure|confirm|confirmed|proceed|continue|ok|okay|definitely|absolutely|correct|fine)(?:\s+(?:please|it|that|do it|go ahead))?$/,
    /^(?:do it|go ahead|send it|sounds good)$/,
    /^(?:yes|yeah|yep|sure|ok|okay)\s+(?:please|confirm|do it|go ahead|proceed|send it)(?:\s+(?:it|that))?$/,
  ];
  const cancelPatterns = [
    /^(?:no|nope|nah|cancel|stop|abort|reject|decline|dismiss|negative|never mind|nevermind|forget it|don't|do not|drop it)(?:\s+(?:please|it|that|now|do it))?$/,
    /^(?:no thanks|no thank you)$/,
    /^(?:no|nope|nah)\s+(?:please\s+)?(?:cancel|stop|abort|reject|decline|never mind|don't|do not)(?:\s+(?:it|that|do it))?$/,
  ];
  if (confirmPatterns.some((pattern) => pattern.test(normalized))) {
    return 'confirm';
  }
  if (cancelPatterns.some((pattern) => pattern.test(normalized))) {
    return 'cancel';
  }
  return null;
}
