import { z } from 'zod';

export type SecurityTier = 1 | 2 | 3; // 1 = Safe (Auto), 2 = Reversible, 3 = High Risk

export interface ToolContext {
  sessionId: string;
  timestamp: number;
  isConfirmedByUser: boolean;
  contentRefinementAllowed?: boolean;
  signal?: AbortSignal;
}

export interface AgentTool<TParams = any, TResult = any> {
  name: string;
  description: string;
  securityTier: SecurityTier;
  schema: z.ZodType<TParams, any, any>;
  execute(params: TParams, context: ToolContext): Promise<TResult>;
}

export interface ToolCallPayload {
  tool: string;
  params: Record<string, any>;
}

export interface ToolInvocationRecord {
  id: string;
  toolName: string;
  parameters: Record<string, any>;
  result?: Record<string, any>;
  status: 'pending' | 'approved' | 'rejected' | 'success' | 'failed';
  securityTier: SecurityTier;
  executedAt: number;
}
