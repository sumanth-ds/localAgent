import type { MemoryRecord } from '../../types/memory';

export class PromptBuilder {
  static buildPrompt(
    userInput: string,
    memories: MemoryRecord[],
    availableToolSchemas: string
  ): string {
    const memorySection = memories
      .slice(0, 3)
      .map((m) => `- ${m.factText}`)
      .join('\n');

    return `<|im_start|>system
You are a private offline Android AI assistant. Today is 2026-10-29.
Your responses must be direct, factual, and brief.
When the user asks you to perform an action, use the exact JSON format:
{"tool": "tool_name", "params": {"key": "value"}}
Never invent tool names. If no tool matches, answer with plain text.

Available tools:
${availableToolSchemas}

User memories:
${memorySection || 'None stored.'}
<|im_end|>
<|im_start|>user
${userInput}<|im_end|>
<|im_start|>assistant
`;
  }
}
