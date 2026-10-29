import { RuntimeFactory } from '../ai/RuntimeFactory';
import { PromptBuilder } from '../ai/PromptBuilder';
import { ToolRegistry } from '../tools/ToolRegistry';
import { AlarmTool } from '../tools/AlarmTool';
import { DeviceStatusTool } from '../tools/DeviceStatusTool';
import { TorchTool } from '../tools/TorchTool';
import { NotesTool } from '../tools/NotesTool';
import { CalendarTool } from '../tools/CalendarTool';
import { MemoryTool } from '../tools/MemoryTool';
import { MemoryEngine } from '../memory/MemoryEngine';
import { SentenceChunker } from '../voice/SentenceChunker';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import type { ToolCallPayload } from '../../types/tools';

export class AIOrchestrator {
  private toolRegistry = new ToolRegistry();
  private runtime = RuntimeFactory.getRuntime();

  constructor() {
    this.toolRegistry.registerTool(AlarmTool);
    this.toolRegistry.registerTool(DeviceStatusTool);
    this.toolRegistry.registerTool(TorchTool);
    this.toolRegistry.registerTool(NotesTool);
    this.toolRegistry.registerTool(CalendarTool);
    this.toolRegistry.registerTool(MemoryTool);
  }

  async processUtterance(userInput: string): Promise<void> {
    const session = useVoiceSessionStore.getState();
    const memory = useMemoryStore.getState();
    const audit = usePrivacyAuditStore.getState();

    session.setStatus('THINKING');
    session.resetStreamingResponse();

    audit.logEvent('MIC_ACCESS', `Transcribed utterance locally: "${userInput}"`);

    // 1. Check for direct explicit memory intent
    const memoryIntent = MemoryEngine.extractMemoryIntent(userInput);
    if (memoryIntent.isMemoryIntent) {
      memory.addMemory(memoryIntent.factText, 'personal_fact');
      audit.logEvent('TOOL_EXEC', `Extracted & committed memory: "${memoryIntent.factText}"`);

      session.setStatus('SPEAKING');
      const ack = `I have remembered that ${memoryIntent.factText}.`;
      session.appendStreamingResponse(ack);

      setTimeout(() => {
        session.setStatus('IDLE');
      }, 1200);
      return;
    }

    // 2. Query & rank relevant memories using hybrid BM25 + cosine scoring
    const candidateMemories = memory.memories;
    const relevantMemories = MemoryEngine.rankMemories(userInput, candidateMemories, 3);
    if (relevantMemories.length > 0) {
      audit.logEvent('MEMORY_READ', `Injected ${relevantMemories.length} ranked memories into context`);
    }

    // 3. Assemble prompt with token budgeting
    const prompt = PromptBuilder.buildPrompt(
      userInput,
      relevantMemories,
      this.toolRegistry.getSchemasDescription()
    );

    // 4. Setup sentence chunker for TTS pipelining
    const chunker = new SentenceChunker((sentence) => {
      // In production, piped directly to NativeAudioTrack via expo-voice-service
      console.log(`[TTS Pipeline] Synthesizing sentence chunk: "${sentence}"`);
    });

    // 5. Execute generation
    let fullText = '';
    try {
      fullText = await this.runtime.generate(prompt, {
        onToken: (token) => {
          session.appendStreamingResponse(token);
          chunker.appendToken(token);
        },
      });
      chunker.flush();
    } catch (e: any) {
      session.setError(e.message || 'Inference error');
      return;
    }

    // 6. Inspect if output contains a structured JSON tool call
    const toolCall = this.extractToolCall(fullText);

    if (toolCall) {
      session.setStatus('EXECUTING_TOOL');
      session.setActiveTool(toolCall.tool);

      try {
        const result = await this.toolRegistry.execute(toolCall, {
          sessionId: `sess-${Date.now()}`,
          timestamp: Date.now(),
          isConfirmedByUser: true,
        });

        session.addToolInvocation({
          id: `inv-${Date.now()}`,
          toolName: toolCall.tool,
          parameters: toolCall.params,
          result,
          status: 'success',
          securityTier: 2,
          executedAt: Date.now(),
        });

        audit.logEvent('TOOL_EXEC', `Executed tool ${toolCall.tool} successfully`);

        // Spoken confirmation
        session.setStatus('SPEAKING');
        const confirmationMsg = `Action completed: ${toolCall.tool.replace('_', ' ')}.`;
        session.resetStreamingResponse();
        session.appendStreamingResponse(confirmationMsg);

        setTimeout(() => {
          session.setStatus('IDLE');
          session.setActiveTool(null);
        }, 1500);
      } catch (err: any) {
        session.setError(`Tool execution failed: ${err.message}`);
      }
    } else {
      session.setStatus('SPEAKING');
      setTimeout(() => {
        session.setStatus('IDLE');
      }, 1000);
    }
  }

  private extractToolCall(text: string): ToolCallPayload | null {
    try {
      const match = text.match(/\{[^{}]*"tool"\s*:\s*"[a-z_]+"\s*,\s*"params"\s*:\s*\{[^{}]*\}\s*\}/i);
      if (match) {
        return JSON.parse(match[0]);
      }
    } catch (_) {}
    return null;
  }
}
