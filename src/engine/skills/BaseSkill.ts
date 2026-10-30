import type { AgentSkill, SkillActionResult, SkillHealth, SkillId, SkillStatus } from '../../types/skills';
import type { SecurityTier, ToolContext } from '../../types/tools';
import { z } from 'zod';

export abstract class BaseSkill<TParams = any, TResult = any> implements AgentSkill<TParams, TResult> {
  abstract id: SkillId;
  abstract name: string;
  abstract description: string;
  abstract category: 'productivity' | 'utility' | 'device' | 'intelligence' | 'organization' | 'communication';
  abstract supportedActions: string[];
  abstract requiredPermissions: string[];
  abstract securityTier: SecurityTier;
  schema?: z.ZodType<TParams, any, any>;

  protected status: SkillStatus = 'ready';
  protected executionCount = 0;
  protected lastError?: string;

  getHealth(): SkillHealth {
    return {
      id: this.id,
      name: this.name,
      status: this.status,
      isAvailable: this.status === 'ready',
      requiredPermissions: this.requiredPermissions,
      lastError: this.lastError,
      executionCount: this.executionCount,
    };
  }

  async execute(action: string, params: TParams, context?: ToolContext): Promise<SkillActionResult<TResult>> {
    this.executionCount++;
    try {
      if (this.schema) {
        params = this.schema.parse(params);
      }
      return await this.handleAction(action, params, context);
    } catch (err: any) {
      this.lastError = err?.message || 'Execution failed';
      return {
        success: false,
        message: `Skill [${this.name}] action "${action}" failed: ${this.lastError}`,
        error: this.lastError,
      };
    }
  }

  protected abstract handleAction(action: string, params: TParams, context?: ToolContext): Promise<SkillActionResult<TResult>>;
}
