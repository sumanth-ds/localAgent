import type { AgentTool, ToolCallPayload, ToolContext } from '../../types/tools';
import { SkillRegistry } from '../skills/SkillRegistry';
import { buildToolSchemasDescription } from './ToolDiscovery';
import {
  getNativeToolManifest,
  getToolActionManifest,
  resolveNativeTool,
  resolveSkillAction,
} from './ToolManifest';
import {
  requiresSkillActionConfirmation,
  resolveConfirmationRequirement,
  mapTargetToConfirmationCategory,
} from '../security/ConfirmationPolicy';
import { useSettingsStore } from '../../state/useSettingsStore';
import type { SkillId } from '../../types/skills';

export interface ToolExecutionDiagnostic {
  timestamp: number;
  requestedTool: string;
  canonicalId: string;
  status: 'success' | 'failed' | 'confirmation_required';
  durationMs: number;
  schemaStatus: 'valid' | 'invalid' | 'unknown';
  permissionStatus: string;
  retryCount: number;
  errorCode?: string;
}

export interface ToolStatusRecord {
  canonicalId: string;
  skill: string;
  registered: boolean;
  handler: string;
  permission: string;
  riskLevel: number;
  schemaValid: boolean;
  timeoutMs: number;
  lastExecution?: ToolExecutionDiagnostic;
}

export interface ToolDryRunResult {
  canonicalId: string;
  valid: boolean;
  permissionStatus: string;
  confirmationRequired: boolean;
  execution: 'not_run';
  errors: string[];
}

class ToolTimeoutError extends Error {
  constructor(toolId: string) {
    super(`The ${toolId} action timed out. Its final device state could not be verified.`);
    this.name = 'ToolTimeoutError';
  }
}

export class ToolRegistry {
  private static instance: ToolRegistry | null = null;
  private tools = new Map<string, AgentTool>();
  private lastExecutions = new Map<string, ToolExecutionDiagnostic>();

  static getInstance(): ToolRegistry {
    if (!this.instance) this.instance = new ToolRegistry();
    return this.instance;
  }

  registerTool(tool: AgentTool): void {
    const existing = this.tools.get(tool.name);
    if (existing === tool) return;
    if (!tool.name.trim() || existing) {
      throw new Error(`Tool registration rejected: "${tool.name}" is empty or already registered.`);
    }
    this.tools.set(tool.name, tool);
  }

  getTool(name: string): AgentTool | undefined {
    const normalized = name
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase();
    return this.tools.get(normalized) || this.tools.get(name);
  }

  getAllTools(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  getSchemasDescription(userInput?: string): string {
    const allSkills = SkillRegistry.getInstance().getAllSkills();
    return buildToolSchemasDescription(userInput, allSkills, this.getAllTools());
  }

  validate(): string[] {
    const skills = SkillRegistry.getInstance().getAllSkills();
    const issues: string[] = [];
    for (const skill of skills) {
      if (typeof skill.execute !== 'function') issues.push(`${skill.id}: skill handler is missing`);
      if (!Array.isArray(skill.requiredPermissions))
        issues.push(`${skill.id}: permission declaration is missing`);
      if (![1, 2, 3, 4].includes(skill.securityTier))
        issues.push(`${skill.id}: risk tier is invalid`);
      if (!skill.schema || typeof skill.schema.safeParse !== 'function')
        issues.push(`${skill.id}: parameter schema is missing`);
      for (const action of skill.supportedActions) {
        const definition = getToolActionManifest([skill]).find((entry) => entry.action === action);
        if (!definition || definition.timeoutMs <= 0)
          issues.push(`${skill.id}.${action}: handler or timeout is not declared`);
      }
    }
    for (const tool of this.tools.values()) {
      if (!tool.name.trim() || typeof tool.execute !== 'function')
        issues.push(`${tool.name}: native tool handler is invalid`);
      if (!tool.schema || typeof tool.schema.safeParse !== 'function')
        issues.push(`${tool.name}: native tool schema is invalid`);
      if (![1, 2, 3, 4].includes(tool.securityTier))
        issues.push(`${tool.name}: native tool risk tier is invalid`);
    }
    const aliases = new Map<string, string>();
    for (const entry of getToolActionManifest(skills)) {
      for (const alias of entry.aliases) {
        const existing = aliases.get(alias);
        if (existing && existing !== `${entry.skillId}.${entry.action}`)
          issues.push(`${alias}: alias maps to multiple canonical tools`);
        aliases.set(alias, `${entry.skillId}.${entry.action}`);
      }
    }
    for (const entry of getNativeToolManifest(this.getAllTools())) {
      if (!this.getTool(entry.name)) issues.push(`${entry.canonicalId}: native handler is missing`);
    }
    return issues;
  }

  getDiagnostics(): ToolExecutionDiagnostic[] {
    return [...this.lastExecutions.values()].sort((a, b) => b.timestamp - a.timestamp);
  }

  getStatusReport(): ToolStatusRecord[] {
    const skills = SkillRegistry.getInstance().getAllSkills();
    const actions = getToolActionManifest(skills);
    const report: ToolStatusRecord[] = actions.map((action) => {
      const skill = skills.find((item) => item.id === action.skillId);
      return {
        canonicalId: `${action.skillId}.${action.action}`,
        skill: skill?.name || action.skillId,
        registered: !!skill && skill.supportedActions.includes(action.action),
        handler: skill?.constructor.name || 'Missing',
        permission: skill?.requiredPermissions.join(', ') || 'None',
        riskLevel: skill?.securityTier || 0,
        schemaValid: !!skill?.schema && typeof skill.schema.safeParse === 'function',
        timeoutMs: action.timeoutMs,
        lastExecution: this.lastExecutions.get(`${action.skillId}.${action.action}`),
      };
    });
    for (const tool of this.getAllTools()) {
      report.push({
        canonicalId: `native.${tool.name}`,
        skill: 'Native',
        registered: true,
        handler: tool.name,
        permission:
          getNativeToolManifest([tool]).length > 0 ? 'Declared in manifest' : 'Runtime/native',
        riskLevel: tool.securityTier,
        schemaValid: typeof tool.schema.safeParse === 'function',
        timeoutMs: getNativeToolManifest([tool])[0]?.timeoutMs || 10000,
        lastExecution: this.lastExecutions.get(`native.${tool.name}`),
      });
    }
    return report;
  }

  dryRun(payload: ToolCallPayload, isConfirmedByUser = false): ToolDryRunResult {
    const skills = SkillRegistry.getInstance();
    const params = this.normalizeParams(payload.params);
    const action = resolveSkillAction(payload.tool, params, skills.getAllSkills());
    if (action) {
      const skill = skills.getSkill(action.skillId);
      if (!skill) {
        return {
          canonicalId: `${action.skillId}.${action.action}`,
          valid: false,
          permissionStatus: 'unknown',
          confirmationRequired: false,
          execution: 'not_run',
          errors: ['Skill handler is missing.'],
        };
      }
      const actionParams =
        payload.tool.trim().toLowerCase() === 'run_skill' &&
        params.params &&
        typeof params.params === 'object'
          ? params.params
          : params;
      const parsed = skill.schema?.safeParse(actionParams);
      const errors = !skill.schema
        ? ['The skill has no parameter schema registered.']
        : parsed && !parsed.success
          ? [parsed.error.issues[0]?.message || 'Parameters do not match the skill schema.']
          : [];
      const appPermissionKey: Partial<
        Record<SkillId, keyof ReturnType<typeof useSettingsStore.getState>['appPermissions']>
      > = {
        whatsapp: 'whatsapp',
        phone: 'phone',
        sms: 'sms',
        device_commands: 'system',
      };
      const permissionKey = appPermissionKey[action.skillId];
      const appPermission = permissionKey
        ? useSettingsStore.getState().appPermissions[permissionKey]
        : 'FULL';
      if (appPermission === 'BLOCKED')
        errors.push('Feature is blocked in App Permissions settings.');
      const confirmationRequired = resolveConfirmationRequirement({
        category: mapTargetToConfirmationCategory(action.skillId),
        isConfirmedByUser,
        appPermission,
        defaultRequiresConfirmation: requiresSkillActionConfirmation(
          action.skillId,
          action.action,
          skill.securityTier,
          isConfirmedByUser
        ),
      });
      return {
        canonicalId: `${action.skillId}.${action.action}`,
        valid: errors.length === 0,
        permissionStatus:
          appPermission === 'BLOCKED'
            ? 'blocked'
            : skill.requiredPermissions.length
              ? 'permission declared; not requested by dry-run'
              : 'not required',
        confirmationRequired,
        execution: 'not_run',
        errors,
      };
    }

    const tool = resolveNativeTool(payload.tool, this.getAllTools()) || this.getTool(payload.tool);
    if (!tool) {
      return {
        canonicalId: 'unknown',
        valid: false,
        permissionStatus: 'unknown',
        confirmationRequired: false,
        execution: 'not_run',
        errors: ['No registered tool matches this name or alias.'],
      };
    }
    const parsed = tool.schema.safeParse(params);
    const errors = parsed.success
      ? []
      : [parsed.error.issues[0]?.message || 'Parameters do not match the tool schema.'];
    const confirmationRequired = tool.securityTier >= 3 && !isConfirmedByUser;
    return {
      canonicalId: `native.${tool.name}`,
      valid: errors.length === 0,
      permissionStatus: 'validated without requesting Android permissions',
      confirmationRequired,
      execution: 'not_run',
      errors,
    };
  }

  private recordExecution(diagnostic: ToolExecutionDiagnostic): void {
    this.lastExecutions.set(diagnostic.canonicalId, diagnostic);
  }

  recordUnknownToolRequest(requestedTool: string): void {
    this.recordExecution({
      timestamp: Date.now(),
      requestedTool,
      canonicalId: 'unknown',
      status: 'failed',
      durationMs: 0,
      schemaStatus: 'unknown',
      permissionStatus: 'unknown',
      retryCount: 0,
      errorCode: 'UNKNOWN_TOOL',
    });
  }

  private async runWithTimeout<T>(
    toolId: string,
    timeoutMs: number,
    context: ToolContext,
    execute: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    const controller = new AbortController();
    const abortFromParent = () => controller.abort();
    context.signal?.addEventListener('abort', abortFromParent, { once: true });
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_, reject) => {
      timeoutTimer = setTimeout(() => {
        controller.abort();
        reject(new ToolTimeoutError(toolId));
      }, timeoutMs);
    });
    try {
      return await Promise.race([execute(controller.signal), timeout]);
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      context.signal?.removeEventListener('abort', abortFromParent);
    }
  }

  /**
   * Deeply normalizes parameters, auto-converting numeric and boolean strings
   * so LLM stringified parameters (e.g. {"hour": "7"}) are parsed seamlessly.
   */
  private normalizeParams(params: unknown): Record<string, unknown> {
    if (!params || typeof params !== 'object') return {};
    if (Array.isArray(params)) {
      return { items: params.map((item) => this.normalizeParams(item)) };
    }

    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(params as Record<string, unknown>)) {
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
          sanitized[key] = Number(trimmed);
        } else if (trimmed.toLowerCase() === 'true') {
          sanitized[key] = true;
        } else if (trimmed.toLowerCase() === 'false') {
          sanitized[key] = false;
        } else {
          sanitized[key] = trimmed;
        }
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        sanitized[key] = this.normalizeParams(val);
      } else {
        sanitized[key] = val;
      }
    }
    return sanitized;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async execute(payload: ToolCallPayload, context: ToolContext): Promise<any> {
    if (context.signal?.aborted) throw new Error('Tool execution cancelled before it started.');
    const cleanParams = this.normalizeParams(payload.params);
    const skills = SkillRegistry.getInstance();
    const action = resolveSkillAction(payload.tool, cleanParams, skills.getAllSkills());
    if (action) {
      const startedAt = Date.now();
      const nestedParams = cleanParams.params;
      const actionParams =
        payload.tool.trim().toLowerCase() === 'run_skill' &&
        nestedParams &&
        typeof nestedParams === 'object' &&
        !Array.isArray(nestedParams)
          ? (nestedParams as Record<string, unknown>)
          : cleanParams;
      const actionSkill = skills.getSkill(action.skillId);
      if (!actionSkill?.schema) {
        this.recordExecution({
          timestamp: Date.now(),
          requestedTool: payload.tool,
          canonicalId: `${action.skillId}.${action.action}`,
          status: 'failed',
          durationMs: Date.now() - startedAt,
          schemaStatus: 'unknown',
          permissionStatus: 'not_checked',
          retryCount: 0,
          errorCode: 'MISSING_SKILL_SCHEMA',
        });
        throw new Error(
          `The ${action.skillId} skill has no parameter schema registered. No action was performed.`
        );
      }

      const appPermissionKey: Partial<
        Record<SkillId, keyof ReturnType<typeof useSettingsStore.getState>['appPermissions']>
      > = {
        whatsapp: 'whatsapp',
        phone: 'phone',
        sms: 'sms',
        device_commands: 'system',
      };
      const permissionKey = appPermissionKey[action.skillId];
      const appPermission = permissionKey
        ? useSettingsStore.getState().appPermissions[permissionKey]
        : 'FULL';
      if (appPermission === 'BLOCKED') {
        this.recordExecution({
          timestamp: Date.now(),
          requestedTool: payload.tool,
          canonicalId: `${action.skillId}.${action.action}`,
          status: 'failed',
          durationMs: Date.now() - startedAt,
          schemaStatus: 'valid',
          permissionStatus: 'blocked',
          retryCount: 0,
          errorCode: 'PERMISSION_BLOCKED',
        });
        throw new Error(`Feature is blocked in App Permissions settings: ${action.skillId}`);
      }

      const isConfirmedByUser = context.isConfirmedByUser ?? false;
      const requiresConfirmation = resolveConfirmationRequirement({
        category: mapTargetToConfirmationCategory(action.skillId),
        isConfirmedByUser,
        appPermission,
        defaultRequiresConfirmation:
          requiresSkillActionConfirmation(
            action.skillId,
            action.action,
            actionSkill.securityTier,
            isConfirmedByUser
          ) || actionSkill.securityTier >= 3,
      });

      if (requiresConfirmation) {
        this.recordExecution({
          timestamp: Date.now(),
          requestedTool: payload.tool,
          canonicalId: `${action.skillId}.${action.action}`,
          status: 'confirmation_required',
          durationMs: Date.now() - startedAt,
          schemaStatus: 'valid',
          permissionStatus: 'permission_required',
          retryCount: 0,
          errorCode: 'CONFIRMATION_REQUIRED',
        });
        throw new Error(
          `Security Tier ${actionSkill.securityTier} policy violation: explicit confirmation required before executing ${action.skillId}.${action.action}.`
        );
      }
      if (action.skillId === 'notes') {
        actionParams.content =
          actionParams.content ?? actionParams.text ?? actionParams.body ?? actionParams.note;
        actionParams.query = actionParams.query ?? actionParams.search ?? actionParams.searchTerm;
      }
      let result: Awaited<ReturnType<typeof skills.executeSkill>>;
      try {
        result = await this.runWithTimeout(
          `${action.skillId}.${action.action}`,
          action.timeoutMs,
          context,
          (signal) =>
            skills.executeSkill(action.skillId, action.action, actionParams, { ...context, signal })
        );
      } catch (error) {
        this.recordExecution({
          timestamp: Date.now(),
          requestedTool: payload.tool,
          canonicalId: `${action.skillId}.${action.action}`,
          status: 'failed',
          durationMs: Date.now() - startedAt,
          schemaStatus: 'valid',
          permissionStatus: 'unknown',
          retryCount: 0,
          errorCode:
            error instanceof ToolTimeoutError
              ? 'TIMEOUT'
              : error instanceof Error
                ? error.name
                : 'TOOL_EXECUTION_FAILED',
        });
        throw error;
      }
      this.recordExecution({
        timestamp: Date.now(),
        requestedTool: payload.tool,
        canonicalId: `${action.skillId}.${action.action}`,
        status:
          result.error === 'CONFIRMATION_REQUIRED'
            ? 'confirmation_required'
            : result.success
              ? 'success'
              : 'failed',
        durationMs: Date.now() - startedAt,
        schemaStatus: result.error === 'INVALID_ARGUMENT' ? 'invalid' : 'valid',
        permissionStatus:
          result.error === 'PERMISSION_BLOCKED'
            ? 'blocked'
            : result.error?.startsWith('PERMISSION')
              ? 'denied'
              : actionSkill.requiredPermissions.length
                ? 'checked'
                : 'not_required',
        retryCount: 0,
        errorCode: result.error,
      });
      if (result.error === 'CONFIRMATION_REQUIRED') {
        return { status: 'confirmation_required', message: result.message, error: result.error };
      }
      return {
        ...(result.data && typeof result.data === 'object' ? result.data : {}),
        status: result.success ? 'success' : 'failed',
        message: result.message,
        error: result.error,
      };
    }

    const tool = resolveNativeTool(payload.tool, this.getAllTools()) || this.getTool(payload.tool);
    if (!tool) {
      this.recordUnknownToolRequest(payload.tool);
      console.warn('[ToolRegistry] Unknown tool request:', payload.tool);
      throw new Error(
        `I couldn't access the requested tool (${payload.tool}). No action was performed.`
      );
    }

    // Enforce Tier 3 & Tier 4 Confirmation Policy
    if (tool.securityTier >= 3 && !context.isConfirmedByUser) {
      throw new Error(
        `Security Tier ${tool.securityTier} policy violation: explicit confirmation required to execute "${payload.tool}".`
      );
    }

    // Validate parameters against Zod schema with user-friendly error formatting
    const parseResult = tool.schema.safeParse(cleanParams);
    if (!parseResult.success) {
      const issue = parseResult.error.issues[0];
      const fieldPath = issue?.path?.join('.') || 'parameter';
      const issueObj = issue as unknown as { expected?: string; received?: string };
      const humanMessage = issue
        ? `Invalid ${fieldPath}: expected ${issue.code === 'invalid_type' ? issueObj.expected : 'valid value'}, received ${issue.code === 'invalid_type' ? issueObj.received : typeof cleanParams[fieldPath]}`
        : 'Invalid tool parameters';
      this.recordExecution({
        timestamp: Date.now(),
        requestedTool: payload.tool,
        canonicalId: `native.${tool.name}`,
        status: 'failed',
        durationMs: 0,
        schemaStatus: 'invalid',
        permissionStatus: 'not_checked',
        retryCount: 0,
        errorCode: 'INVALID_ARGUMENT',
      });
      throw new Error(humanMessage);
    }

    const startedAt = Date.now();
    try {
      const nativeManifest = getNativeToolManifest(this.getAllTools()).find(
        (entry) => entry.name === tool.name
      );
      const result = await this.runWithTimeout(
        `native.${tool.name}`,
        nativeManifest?.timeoutMs || 10000,
        context,
        (signal) => tool.execute(parseResult.data, { ...context, signal })
      );
      const failed =
        !!result &&
        typeof result === 'object' &&
        (('status' in result &&
          ['failed', 'error', 'permission_required'].includes(String(result.status))) ||
          ('success' in result && result.success === false));
      this.recordExecution({
        timestamp: Date.now(),
        requestedTool: payload.tool,
        canonicalId: `native.${tool.name}`,
        status: failed ? 'failed' : 'success',
        durationMs: Date.now() - startedAt,
        schemaStatus: 'valid',
        permissionStatus:
          failed &&
          typeof result === 'object' &&
          'status' in result &&
          String(result.status).includes('permission')
            ? 'denied'
            : 'checked',
        retryCount: 0,
        errorCode:
          failed && typeof result === 'object' && 'code' in result
            ? String(result.code)
            : undefined,
      });
      return result;
    } catch (error) {
      this.recordExecution({
        timestamp: Date.now(),
        requestedTool: payload.tool,
        canonicalId: `native.${tool.name}`,
        status: 'failed',
        durationMs: Date.now() - startedAt,
        schemaStatus: 'valid',
        permissionStatus: 'unknown',
        retryCount: 0,
        errorCode: error instanceof Error ? error.name : 'TOOL_EXECUTION_FAILED',
      });
      throw error;
    }
  }
}
