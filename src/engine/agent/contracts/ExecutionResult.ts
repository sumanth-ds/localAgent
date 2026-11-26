import type { ExecutionMethod } from './AgentAction';

export type VerificationEvidenceLevel =
  | 'NOT_ATTEMPTED'
  | 'ATTEMPTED'
  | 'HANDED_OFF'
  | 'VERIFIED_COMPLETED'
  | 'OUTCOME_UNKNOWN';

export type ExecutionStatus =
  | 'SUCCESS'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED'
  | 'OUTCOME_UNKNOWN'
  | 'CAPABILITY_DENIED'
  | 'AWAITING_CONFIRMATION';

export interface ExecutionResult {
  schemaVersion: 1;
  success: boolean;
  status: ExecutionStatus;
  executionMethod: ExecutionMethod;
  evidenceLevel: VerificationEvidenceLevel;
  message: string;
  verified: boolean;
  errorCode?: string;
  data?: Record<string, unknown>;
}

export interface CapabilityAvailability {
  supported: boolean;
  permissionGranted: boolean;
  specialAccessGranted: boolean;
  systemRoleSatisfied: boolean;
  distributionAllowed: boolean;
  currentlyExecutable: boolean;
  reason?: string;
}

export interface CapabilityDecision {
  allowed: boolean;
  availability: CapabilityAvailability;
  selectedMethod?: ExecutionMethod;
  reason?: string;
}
