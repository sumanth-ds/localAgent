import { z } from 'zod';
import type { SecurityTier, ToolContext } from './tools';

export type SkillId =
  | 'notes'
  | 'tasks'
  | 'reminders'
  | 'calculator'
  | 'calendar'
  | 'contacts'
  | 'file_search'
  | 'document_summary'
  | 'translation'
  | 'writing_assistant'
  | 'meeting_notes'
  | 'personal_memory'
  | 'device_commands'
  | 'notifications'
  | 'agent_orchestrator'
  | 'phone'
  | 'sms'
  | 'whatsapp'
  | 'email';

export type SkillStatus = 'ready' | 'loading' | 'disabled' | 'error';

export interface SkillHealth {
  id: SkillId;
  name: string;
  status: SkillStatus;
  isAvailable: boolean;
  requiredPermissions: string[];
  lastError?: string;
  executionCount: number;
}

export interface SkillActionResult<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
  suggestedFollowUp?: string;
}

export interface AgentSkill<TParams = unknown, TResult = unknown> {
  id: SkillId;
  name: string;
  description: string;
  category: 'productivity' | 'utility' | 'device' | 'intelligence' | 'organization' | 'communication';
  supportedActions: string[];
  requiredPermissions: string[];
  securityTier: SecurityTier;
  schema?: z.ZodType<TParams, z.ZodTypeDef, unknown>;
  execute(action: string, params: TParams, context?: ToolContext): Promise<SkillActionResult<TResult>>;
  getHealth(): SkillHealth;
}
