/**
 * Transactional Automation & Deterministic Policy Types (Subsystem 5).
 *
 * Aligns with DOC-VOICE-007 v3.0.0 Production Architecture.
 */

export type RiskTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'DESTRUCTIVE';

export type PolicyDecision =
  | 'ALLOW'
  | 'REQUIRE_PHYSICAL_CONFIRMATION'
  | 'REQUIRE_BIOMETRIC_AUTH'
  | 'DENY';

export type TransactionStatus =
  | 'CREATED'
  | 'WAITING_FOR_WINDOW'
  | 'RESOLVING_TARGET'
  | 'EXECUTING'
  | 'VERIFYING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELLED';

export interface AutomationTransaction {
  transactionId: string;
  sessionId: string;
  action: string;
  target?: string | null;
  parameters: Record<string, unknown>;
  expectedPackage?: string | null;
  status: TransactionStatus;
  timeoutMs: number;
  createdAt: number;
  errorMessage?: string | null;
}

export interface PolicyEvaluationResult {
  action: string;
  riskTier: RiskTier;
  decision: PolicyDecision;
  reason: string;
}
