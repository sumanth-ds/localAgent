import { BaseSkill } from './BaseSkill';
import type { 
  AgentIntent, 
  ValidationResult, 
  VerificationResult, 
  ExecutionResult, 
  SkillContract 
} from '../../types/skillContract';
import type { SkillId, SkillActionResult } from '../../types/skills';
import type { SecurityTier, ToolContext } from '../../types/tools';
import { z } from 'zod';

export abstract class EnhancedBaseSkill<TParams = any, TResult = any> 
  extends BaseSkill<TParams, TResult> 
  implements SkillContract<TParams, TResult> {
  
  abstract parseIntent(rawIntent: string): Partial<AgentIntent> | null;
  
  abstract validate(
    intent: AgentIntent,
    context: ToolContext
  ): Promise<ValidationResult>;
  
  async execute(
    action: string,
    params: TParams,
    context?: ToolContext
  ): Promise<SkillActionResult<TResult>> {
    const skillContext = context || {
      sessionId: `skill-${Date.now()}`,
      timestamp: Date.now(),
      isConfirmedByUser: false,
    };
    const intent: AgentIntent = {
      skill: this.id,
      action,
      params: params as Record<string, any>,
      confidence: 1,
      requiresConfirmation: false,
    };
    const { actionResult } = await this.executeIntent(intent, skillContext);
    return actionResult;
  }

  async executeIntent(
    intent: AgentIntent,
    context: ToolContext
  ): Promise<{
    actionResult: SkillActionResult<TResult>;
    executionResult: ExecutionResult;
  }> {
    this.executionCount++;
    
    try {
      // Validate before execution
      const validation = await this.validate(intent, context);
      if (!validation.isValid) {
        return {
          actionResult: {
            success: false,
            message: `Validation failed: ${validation.error || 'Missing required fields'}`,
            error: validation.error,
          },
          executionResult: {
            executionType: 'failed',
            actualOutcome: 'failed',
          },
        };
      }

      if (validation.needsConfirmation && !context.isConfirmedByUser) {
        return {
          actionResult: {
            success: false,
            message: validation.confirmationPrompt || 'Please confirm before I take this action. No change was made.',
            error: 'CONFIRMATION_REQUIRED',
          },
          executionResult: { executionType: 'failed', actualOutcome: 'failed' },
        };
      }
      
      // Execute the actual action
      const actionResult = await this.handleAction(intent.action, intent.params as TParams, context);
      
      // Determine execution result based on what actually happened
      const executionResult = await this.determineExecutionResult(intent, actionResult, context);
      
      return { actionResult, executionResult };
    } catch (err: any) {
      this.lastError = err?.message || 'Execution failed';
      const errorResult = await this.handleError(err, intent, context);
      
      return {
        actionResult: errorResult,
        executionResult: {
          executionType: 'failed',
          actualOutcome: 'failed',
          fallbackUsed: false,
        },
      };
    }
  }
  
  async verify(
    executionResult: ExecutionResult,
    actionResult: SkillActionResult<TResult>,
    context: ToolContext
  ): Promise<VerificationResult> {
    // Default implementation - subclasses should override with skill-specific verification
    if (executionResult.executionType === 'direct' && actionResult.success) {
      return {
        verified: true,
        verificationType: 'direct',
        message: 'Action completed successfully',
      };
    } else if (executionResult.executionType === 'app_open') {
      return {
        verified: false,
        verificationType: 'unverifiable',
        message: 'Action requires manual verification in the opened app',
      };
    } else if (executionResult.executionType === 'partial') {
      return {
        verified: false,
        verificationType: 'indirect',
        message: 'Action was partially completed',
      };
    } else {
      return {
        verified: false,
        verificationType: 'unverifiable',
        message: 'Action could not be verified',
      };
    }
  }
  
  async handleError(
    error: any,
    intent: AgentIntent,
    context: ToolContext
  ): Promise<SkillActionResult<TResult>> {
    // Default error handling - subclasses should override
    return {
      success: false,
      message: `Skill [${this.name}] action "${intent.action}" failed: ${error.message}`,
      error: error.message,
    };
  }
  
  canHandle(intent: AgentIntent): boolean {
    return intent.skill === this.id && this.supportedActions.includes(intent.action);
  }
  
  protected abstract determineExecutionResult(
    intent: AgentIntent,
    actionResult: SkillActionResult<TResult>,
    context: ToolContext
  ): Promise<ExecutionResult>;
  
  getHealth() {
    const baseHealth = super.getHealth();
    return {
      ...baseHealth,
      capabilities: this.supportedActions,
      limitations: this.getLimitations(),
      supportsDirectExecution: this.supportsDirectExecution(),
      requiresAppInstallation: this.requiresAppInstallation(),
      verificationSupported: this.supportsVerification(),
    };
  }
  
  // Abstract methods for subclasses to implement
  protected abstract getLimitations(): string[];
  protected abstract supportsDirectExecution(): boolean;
  protected abstract requiresAppInstallation(): boolean;
  protected abstract supportsVerification(): boolean;
}
