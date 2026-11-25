import type { SecurityTier } from '../../types/tools';
import type { SkillId } from '../../types/skills';
import {
  useSettingsStore,
  type ConfirmationCategory,
  type CategoryConfirmationOverride,
  type ActionConfirmationOverrides,
} from '../../state/useSettingsStore';

export type { ConfirmationCategory, CategoryConfirmationOverride, ActionConfirmationOverrides };

export interface GlobalConfirmationSettings {
  masterEnabled: boolean;
  overrides: ActionConfirmationOverrides;
}

export function getGlobalConfirmationSettings(): GlobalConfirmationSettings {
  const state = useSettingsStore.getState();
  return {
    masterEnabled: state.globalActionConfirmationEnabled ?? true,
    overrides: state.actionConfirmationOverrides ?? {
      phone: 'GLOBAL',
      sms: 'GLOBAL',
      whatsapp: 'GLOBAL',
      other: 'GLOBAL',
    },
  };
}

export function mapTargetToConfirmationCategory(target?: string): ConfirmationCategory {
  const lower = (target ?? '').toLowerCase();
  if (lower.includes('phone') || lower.includes('call')) return 'phone';
  if (lower.includes('sms')) return 'sms';
  if (lower.includes('whatsapp')) return 'whatsapp';
  return 'other';
}

/**
 * Centralized confirmation resolver combining:
 * 1. App-level BLOCKED guard (never executes)
 * 2. Per-category override ('ALWAYS_ASK' | 'AUTO_EXECUTE' | 'GLOBAL')
 * 3. Global master confirmation toggle (`masterEnabled`)
 */
export function resolveConfirmationRequirement(params: {
  category: ConfirmationCategory;
  isConfirmedByUser?: boolean;
  appPermission?: 'FULL' | 'CONFIRM' | 'BLOCKED';
  defaultRequiresConfirmation?: boolean;
  settings?: GlobalConfirmationSettings;
}): boolean {
  const {
    category,
    isConfirmedByUser = false,
    appPermission = 'FULL',
    defaultRequiresConfirmation = true,
    settings = getGlobalConfirmationSettings(),
  } = params;

  if (isConfirmedByUser || appPermission === 'BLOCKED') {
    return false;
  }

  const override = settings.overrides?.[category] ?? 'GLOBAL';
  if (override === 'ALWAYS_ASK') {
    return true;
  }
  if (override === 'AUTO_EXECUTE') {
    return false;
  }

  // 'GLOBAL': respect the global master confirmation toggle
  if (!settings.masterEnabled) {
    return false;
  }

  return appPermission === 'CONFIRM' ? true : defaultRequiresConfirmation;
}

export function requiresExplicitConfirmation(
  securityTier: SecurityTier,
  isConfirmedByUser: boolean,
  targetOrCategory?: string,
  settings?: GlobalConfirmationSettings,
): boolean {
  if (isConfirmedByUser) return false;
  const category = mapTargetToConfirmationCategory(targetOrCategory);
  return resolveConfirmationRequirement({
    category,
    isConfirmedByUser,
    defaultRequiresConfirmation: securityTier >= 3,
    settings,
  });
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
  settings?: GlobalConfirmationSettings,
): boolean {
  if (isConfirmedByUser) return false;
  const isDestructive = DESTRUCTIVE_SKILL_ACTIONS[skillId]?.includes(action) ?? false;
  const category = mapTargetToConfirmationCategory(skillId);
  return resolveConfirmationRequirement({
    category,
    isConfirmedByUser,
    defaultRequiresConfirmation: securityTier >= 3 || isDestructive,
    settings,
  });
}

export function shouldRequireActionConfirmation(
  riskLevel: 'low' | 'medium' | 'high',
  requiresConfirmation: boolean,
  appPermission: 'FULL' | 'CONFIRM' | 'BLOCKED',
  securityTier?: SecurityTier,
  targetOrCategory?: string,
  settings?: GlobalConfirmationSettings,
): boolean {
  if (appPermission === 'BLOCKED') {
    return false;
  }
  const category = mapTargetToConfirmationCategory(targetOrCategory);
  const isHighRiskOrTier3 = riskLevel === 'high' || (securityTier !== undefined && securityTier >= 3);
  const defaultNeedsConfirm =
    isHighRiskOrTier3 ||
    appPermission === 'CONFIRM' ||
    (appPermission !== 'FULL' && requiresConfirmation);

  return resolveConfirmationRequirement({
    category,
    appPermission,
    defaultRequiresConfirmation: defaultNeedsConfirm,
    settings,
  });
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
