import type { AgentTool, ToolCallPayload, ToolContext } from '../../types/tools';
import { ZodError } from 'zod';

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

  getSchemasDescription(): string {
    const signatures: Record<string, string> = {
      set_alarm: '- set_alarm: Sets a device alarm. Parameters: {"hour": number (0-23), "minutes": number (0-59), "label": string}',
      toggle_torch: '- toggle_torch: Turns device flashlight on or off. Parameters: {"enabled": boolean (true/false)}',
      create_note: '- create_note: Saves a note privately. Parameters: {"title": string, "content": string}',
      create_calendar_event: '- create_calendar_event: Adds an event. Parameters: {"title": string, "time": string}',
      delete_calendar_event: '- delete_calendar_event: Deletes an event (Tier 3). Parameters: {"eventId": string}',
      save_memory: '- save_memory: Remembers a personal fact. Parameters: {"fact": string}',
      get_battery: '- get_battery: Checks device battery status. Parameters: {}',
    };

    return this.getAllTools()
      .map((t) => signatures[t.name] || `- ${t.name}: ${t.description} (Security Tier ${t.securityTier})`)
      .join('\n');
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
    const tool = this.tools.get(payload.tool);
    if (!tool) {
      throw new Error(`Tool not found: ${payload.tool}`);
    }

    // Enforce DOC-SEC-004 Tier 3 Confirmation Policy
    if (tool.securityTier === 3 && !context.isConfirmedByUser) {
      throw new Error(`Security Tier 3 policy violation: explicit confirmation required to execute "${payload.tool}".`);
    }

    // Normalize incoming parameters
    const cleanParams = this.normalizeParams(payload.params);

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
