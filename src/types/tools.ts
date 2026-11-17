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

export interface ToolInvocationRecord {
  id: string;
  toolName: string;
  parameters: Record<string, unknown>;
  result?: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'success' | 'failed';
  securityTier: SecurityTier;
  executedAt: number;
}
