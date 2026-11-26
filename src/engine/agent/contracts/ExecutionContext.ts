import type { DistributionProfile } from './AgentAction';

export type ForegroundContext =
  | { status: 'AVAILABLE'; packageName: string; activityName?: string }
  | { status: 'UNAVAILABLE'; reason: string };

export interface TaskCancellationRequest {
  requestId: string;
  taskId: string;
  cancellationToken: string;
  reason: string;
}

export type CancellationOutcome =
  | 'CANCELLATION_ACCEPTED'
  | 'CANCELLATION_COMPLETED'
  | 'CANCELLATION_TOO_LATE'
  | 'CANCELLATION_OUTCOME_UNKNOWN';

export interface TaskCancellationResult {
  schemaVersion: 1;
  taskId: string;
  outcome: CancellationOutcome;
  reason: string;
}

export interface ExecutionContext {
  schemaVersion: 1;
  requestId: string;
  sessionId: string;
  taskId: string;
  stepId: string;
  distributionProfile: DistributionProfile;
  networkAllowed: boolean;
  idempotencyKey: string;
  cancellationToken: string;
  confirmationId?: string;
  signal: AbortSignal;
}
