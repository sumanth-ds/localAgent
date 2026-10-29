export interface ExpoAgentToolsModuleContract {
  executeTool(toolName: string, paramsJson: string): Promise<string>;
  getAvailableTools(): string[];
}
