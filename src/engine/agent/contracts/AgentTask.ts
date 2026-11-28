import type { AgentAction } from './AgentAction';
import type { ExecutionResult } from './ExecutionResult';

export type InstructionSource = 'floating_icon' | 'in_app_voice';

export interface VoiceInstructionRequest {
  requestId: string;
  sessionId: string;
  utteranceId: string;
  source: InstructionSource;
  transcript: string;
  locale: string;
  createdAt: number;
  signal: AbortSignal;
}

export type TaskStatus =
  | 'RECEIVED'
  | 'UNDERSTANDING'
  | 'PLANNING'
  | 'AWAITING_USER_INPUT'
  | 'AWAITING_CONFIRMATION'
  | 'EXECUTING'
  | 'WAITING_FOR_OBSERVATION'
  | 'VERIFYING'
  | 'WAITING_FOR_USER_COMMAND'
  | 'PAUSED'
  | 'RESUMING'
  | 'COMPLETED'
  | 'PARTIALLY_COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'OUTCOME_UNKNOWN';

export interface TaskStep {
  stepId: string;
  index: number;
  action: AgentAction;
  status: TaskStatus;
  idempotencyKey: string;
  dependsOn: string[];
  result?: ExecutionResult;
}

export interface AgentTask {
  taskId: string;
  requestId: string;
  sessionId: string;
  utteranceId: string;
  source: InstructionSource;
  transcript: string;
  status: TaskStatus;
  steps: TaskStep[];
  createdAt: number;
  updatedAt: number;
  summary?: string;
  errorCode?: string;
}
