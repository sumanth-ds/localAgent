import type { AgentTool, ToolCallPayload, ToolContext } from '../../types/tools';
import { SkillRegistry } from '../skills/SkillRegistry';
import type { SkillId } from '../../types/skills';
import { useSettingsStore } from '../../state/useSettingsStore';
import type { AppTarget } from '../../types/agentControl';
import { buildToolSchemasDescription } from './ToolDiscovery';

export class ToolRegistry {
  private tools = new Map<string, AgentTool>();

  registerTool(tool: AgentTool): void {
    this.tools.set(tool.name, tool);
  }

  getTool(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  getAllTools(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  getSchemasDescription(userInput?: string): string {
    const allSkills = SkillRegistry.getInstance().getAllSkills();
    return buildToolSchemasDescription(userInput, allSkills);
  }

  /**
   * Deeply normalizes parameters, auto-converting numeric and boolean strings
   * so LLM stringified parameters (e.g. {"hour": "7"}) are parsed seamlessly.
   */
  private normalizeParams(params: any): any {
    if (!params || typeof params !== 'object') return params ?? {};
    if (Array.isArray(params)) {
      return params.map((item) => this.normalizeParams(item));
    }

    const sanitized: Record<string, any> = {};
    for (const [key, val] of Object.entries(params)) {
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
      } else if (val && typeof val === 'object') {
        sanitized[key] = this.normalizeParams(val);
      } else {
        sanitized[key] = val;
      }
    }
    return sanitized;
  }

  async execute(payload: ToolCallPayload, context: ToolContext): Promise<any> {
    if (context.signal?.aborted) throw new Error('Tool execution cancelled before it started.');
    const cleanParams = this.normalizeParams(payload.params);
    const requestedTool = payload.tool.trim().toLowerCase();

    // Small local models often return the capability name (“note”) instead
    // of the exact registered tool name (“create_note”). Normalize those
    // common note variants before the strict tool lookup below.
    const noteToolAliases = new Set([
      'note', 'notes', 'save_note', 'add_note', 'create_note', 'list_notes',
      'view_notes', 'search_notes', 'find_note',
    ]);
    if (noteToolAliases.has(requestedTool)) {
      const requestedAction = String(cleanParams.action || '');
      const aliasAction = requestedTool === 'list_notes' || requestedTool === 'view_notes'
        ? 'list'
        : requestedTool === 'search_notes' || requestedTool === 'find_note'
          ? 'search'
          : 'create';
      // Do not let a vague tool alias execute note edits or deletions without
      // an explicit, correctly named tool call and the normal confirmation UI.
      const safeNoteActions = new Set(['create', 'list', 'view', 'search']);
      const action = safeNoteActions.has(requestedAction) ? requestedAction : aliasAction;
      const noteParams = {
        ...cleanParams,
        content: cleanParams.content ?? cleanParams.text ?? cleanParams.body ?? cleanParams.note,
        query: cleanParams.query ?? cleanParams.search ?? cleanParams.searchTerm,
      };
      if (action === 'create' && !String(noteParams.content || '').trim()) {
        throw new Error('No note content was provided. Nothing was saved.');
      }
      const result = await SkillRegistry.getInstance().executeSkill('notes', action, noteParams, context);
      if (!result.success) throw new Error(result.message);
      return { ...(result.data && typeof result.data === 'object' ? result.data : {}), status: 'success', message: result.message };
    }

    // Map common tool aliases to SkillRegistry skills
    const skillMapping: Record<string, { skillId: SkillId; action: string }> = {
      create_task: { skillId: 'tasks', action: 'create' },
      create_reminder: { skillId: 'reminders', action: 'create' },
      calculate: { skillId: 'calculator', action: 'calculate' },
      search_contacts: { skillId: 'contacts', action: 'search' },
      search_files: { skillId: 'file_search', action: 'search' },
      summarize_doc: { skillId: 'document_summary', action: 'summarize' },
      translate_text: { skillId: 'translation', action: 'translate' },
      rewrite_text: { skillId: 'writing_assistant', action: 'rewrite' },
      meeting_notes: { skillId: 'meeting_notes', action: 'structure' },
    };

    if (payload.tool === 'run_skill') {
      const skillId = cleanParams.skillId as SkillId;
      const action = String(cleanParams.action || '');
      const skill = SkillRegistry.getInstance().getSkill(skillId);
      if (!skill || !skill.supportedActions.includes(action)) {
        throw new Error('The model requested an unknown skill or unsupported action.');
      }
      const appPermissionKey: Partial<Record<SkillId, AppTarget>> = {
        whatsapp: 'whatsapp', phone: 'phone', sms: 'sms', device_commands: 'system',
      };
      const appPermission = appPermissionKey[skillId];
      const permission = appPermission
        ? (useSettingsStore.getState().appPermissions?.[appPermission] ?? 'FULL')
        : 'FULL';
      if (permission === 'BLOCKED') throw new Error(`${skill.name} is blocked in App Permissions settings.`);
      const res = await SkillRegistry.getInstance().executeSkill(skillId, action, cleanParams.params || {}, {
        ...context,
        isConfirmedByUser: context.isConfirmedByUser,
      });
      if (!res.success && res.error === 'CONFIRMATION_REQUIRED') {
        return { status: 'confirmation_required', message: res.message };
      }
      if (!res.success) throw new Error(res.message);
      return { ...(res.data && typeof res.data === 'object' ? res.data : {}), status: 'success', message: res.message };
    }

    if (skillMapping[payload.tool]) {
      const mapping = skillMapping[payload.tool];
      const res = await SkillRegistry.getInstance().executeSkill(mapping.skillId, mapping.action, cleanParams, context);
      return { ...(res.data && typeof res.data === 'object' ? res.data : {}), status: res.success ? 'success' : 'failed', message: res.message };
    }

    const tool = this.tools.get(payload.tool);
    if (!tool) {
      throw new Error(`Tool not found: ${payload.tool}`);
    }

    // Enforce DOC-SEC-004 Tier 3 Confirmation Policy
    if (tool.securityTier === 3 && !context.isConfirmedByUser) {
      throw new Error(`Security Tier 3 policy violation: explicit confirmation required to execute "${payload.tool}".`);
    }

    // Validate parameters against Zod schema with user-friendly error formatting
    const parseResult = tool.schema.safeParse(cleanParams);
    if (!parseResult.success) {
      const issue = parseResult.error.issues[0];
      const fieldPath = issue?.path?.join('.') || 'parameter';
      const humanMessage = issue
        ? `Invalid ${fieldPath}: expected ${issue.code === 'invalid_type' ? (issue as any).expected : 'valid value'}, received ${issue.code === 'invalid_type' ? (issue as any).received : typeof cleanParams[fieldPath]}`
        : 'Invalid tool parameters';
      throw new Error(humanMessage);
    }

    return await tool.execute(parseResult.data, context);
  }
}
