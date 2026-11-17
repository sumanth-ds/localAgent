import type { SkillId, SkillActionResult as SkillActionResultType } from './skills';
export type { SkillActionResult } from './skills';
import type { SecurityTier, ToolContext } from './tools';
import { z } from 'zod';

export interface AgentIntent {
  skill: SkillId;
  action: string;
  params: Record<string, unknown>;
  confidence: number;
  requiresConfirmation: boolean;
  entities?: {
    contact?: string;
    phoneNumber?: string;
    message?: string;
    date?: string;
    time?: string;
    filePath?: string;
    fileName?: string;
    settingName?: string;
    enabled?: boolean;
    expression?: string;
  };
}

export interface ValidationResult {
  isValid: boolean;
  missingFields?: string[];
  error?: string;
  suggestedFix?: string;
  needsConfirmation?: boolean;
  confirmationPrompt?: string;
}

export interface VerificationResult {
  verified: boolean;
  verificationType: 'direct' | 'indirect' | 'unverifiable';
  evidence?: unknown;
  message: string;
}

export interface ExecutionResult {
  executionType: 'direct' | 'app_open' | 'partial' | 'failed';
  actualOutcome: 'complete' | 'partial' | 'prepared' | 'failed';
  fallbackUsed?: boolean;
  nativeCapabilityUsed?: boolean;
  appOpened?: string;
}

export interface SkillContract<TParams = unknown, TResult = unknown> {
  id: SkillId;
  name: string;
  description: string;
  category: 'productivity' | 'utility' | 'device' | 'intelligence' | 'organization' | 'communication';
  supportedActions: string[];
  requiredPermissions: string[];
  securityTier: SecurityTier;
  schema?: z.ZodType<TParams, z.ZodTypeDef, unknown>;
  
  // Intent Understanding
  canHandle(intent: AgentIntent): boolean;
  parseIntent(rawIntent: string): Partial<AgentIntent> | null;
  
  // Validation Layer
  validate(
    intent: AgentIntent,
    context: ToolContext
  ): Promise<ValidationResult>;
  
  // Execution Layer
  executeIntent(
    intent: AgentIntent,
    context: ToolContext
  ): Promise<{
    actionResult: SkillActionResultType<TResult>;
    executionResult: ExecutionResult;
  }>;
  
  // Verification Layer
  verify(
    executionResult: ExecutionResult,
    actionResult: SkillActionResultType<TResult>,
    context: ToolContext
  ): Promise<VerificationResult>;
  
  // Error Recovery
  handleError(
    error: unknown,
    intent: AgentIntent,
    context: ToolContext
  ): Promise<SkillActionResultType<TResult>>;
  
  // Health & Capability Reporting
  getHealth(): {
    status: 'ready' | 'loading' | 'disabled' | 'error';
    isAvailable: boolean;
    capabilities: string[];
    limitations: string[];
    supportsDirectExecution: boolean;
    requiresAppInstallation: boolean;
    verificationSupported: boolean;
  };
}
