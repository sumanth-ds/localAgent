import type { SecurityTier } from '../../types/tools';

export function requiresExplicitConfirmation(
  securityTier: SecurityTier,
  isConfirmedByUser: boolean,
): boolean {
  return securityTier === 3 && !isConfirmedByUser;
}

export function shouldRequireActionConfirmation(
  riskLevel: 'low' | 'medium' | 'high',
  requiresConfirmation: boolean,
  appPermission: 'FULL' | 'CONFIRM' | 'BLOCKED',
): boolean {
  return riskLevel === 'high' ||
    appPermission === 'CONFIRM' ||
    (requiresConfirmation && appPermission !== 'FULL');
}
