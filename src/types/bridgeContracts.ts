/**
 * Versioned Native Bridge Contract Definitions (Subsystem 5: Automation Runtime).
 *
 * Implements ARC-013:
 * - Versioned cross-runtime JSON schemas for ExpoAgentToolsModule.
 * - Replaces unversioned, unstructured JSON strings with schemaVersion: 1 contracts.
 * - Explicit structured error codes and retryability flags.
 */

export const CURRENT_BRIDGE_SCHEMA_VERSION = 1;

export type BridgeErrorCode =
  | 'TIMEOUT_WAITING_FOR_APP_READY'
  | 'TARGET_NOT_FOUND'
  | 'TARGET_AMBIGUOUS'
  | 'POLICY_DENIED'
  | 'PERMISSION_DENIED'
  | 'SESSION_CANCELLED'
  | 'BIOMETRIC_AUTH_FAILED'
  | 'UNRECOGNIZED_ACTION';

export interface DeviceActionRequest {
  schemaVersion: 1;
  sessionId: string;
  turnId: string;
  transactionId: string;
  action: string;
  target?: string | null;
  parameters: Record<string, unknown>;
  expectedPackage?: string | null;
  timeoutMs?: number;
}

export interface DeviceActionResponse {
  schemaVersion: 1;
  transactionId: string;
  status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'PENDING_CONFIRMATION';
  resultData?: Record<string, unknown>;
  error?: {
    code: BridgeErrorCode;
    message: string;
    retryable: boolean;
  };
}
