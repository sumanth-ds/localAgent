import type { AgentTool, ToolCallPayload, ToolContext } from '../../types/tools';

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
    return this.getAllTools()
      .map((t) => `- ${t.name}: ${t.description} (Security Tier ${t.securityTier})`)
      .join('\n');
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

    // Validate parameters against Zod schema
    const parsedParams = tool.schema.parse(payload.params);
    return await tool.execute(parsedParams, context);
  }
}
