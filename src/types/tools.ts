import { z } from 'zod';

export type SecurityTier = 1 | 2 | 3 | 4; // 1 = Safe (Auto), 2 = Reversible, 3 = High Risk / External, 4 = Destructive Mutation

export interface ToolContext {
  sessionId: string;
  timestamp: number;
  isConfirmedByUser: boolean;
  contentRefinementAllowed?: boolean;
  signal?: AbortSignal;
}

export interface AgentTool<TParams = unknown, TResult = unknown> {
  name: string;
  description: string;
  securityTier: SecurityTier;
  schema: z.ZodType<TParams, z.ZodTypeDef, unknown>;
  execute(params: TParams, context: ToolContext): Promise<TResult>;
}

export interface ToolCallPayload {
  tool: string;
  params: Record<string, unknown>;
}

export type ToolDisplayKind = 'call' | 'sms' | 'whatsapp' | 'contacts' | 'generic';

export type ToolDisplayActionType = 'call' | 'sms' | 'whatsapp' | 'open' | 'rerun';

/**
 * A user-tappable action rendered on a tool card. Actions never leave the
 * device: `call` places a call, `sms` opens the composer, `whatsapp` opens the
 * chat composer. `sms` and `whatsapp` never send content on the user's behalf.
 */
export interface ToolDisplayAction {
  type: ToolDisplayActionType;
  label: string;
  phoneNumber?: string;
  contactName?: string;
  message?: string;
  lastCalledAt?: number;
  callStatus?: string;
  callDurationSeconds?: number;
  toolName?: string;
  params?: Record<string, unknown>;
}

export interface ToolDisplayDetail {
  label: string;
  value: string;
  actionType?: ToolDisplayActionType;
}

/**
 * Presentation-ready, non-redacted view of a tool invocation.
 *
 * Built from the raw tool call *before* parameter redaction so the card can
 * show a contact name, phone number, or message preview. It is persisted in
 * app-private storage only; it must never be logged or transmitted.
 */
export interface ToolDisplayMetadata {
  kind: ToolDisplayKind;
  title: string;
  subtitle?: string;
  contactName?: string;
  phoneNumber?: string;
  messagePreview?: string;
  lastCalledAt?: number;
  callStatus?: string;
  callDurationSeconds?: number;
  statusLabel?: string;
  details?: ToolDisplayDetail[];
  actions: ToolDisplayAction[];
}

export type ToolCardActionState =
  | 'pending'
  | 'confirmed'
  | 'handed_off'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface ToolInvocationRecord {
  id: string;
  toolName: string;
  parameters: Record<string, unknown>;
  result?: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'success' | 'failed';
  securityTier: SecurityTier;
  executedAt: number;
  display?: ToolDisplayMetadata;
  actionState?: ToolCardActionState;
  actionStatusMessage?: string;
}
