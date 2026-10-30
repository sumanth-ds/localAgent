import { RuntimeFactory } from '../ai/RuntimeFactory';
import { PromptBuilder } from '../ai/PromptBuilder';
import { PromptSanitizer } from '../ai/PromptSanitizer';
import { ToolRegistry } from '../tools/ToolRegistry';
import { AlarmTool } from '../tools/AlarmTool';
import { DeviceStatusTool } from '../tools/DeviceStatusTool';
import { TorchTool } from '../tools/TorchTool';
import { NotesTool } from '../tools/NotesTool';
import { CalendarTool } from '../tools/CalendarTool';
import { DeleteEventTool } from '../tools/DeleteEventTool';
import { MemoryTool } from '../tools/MemoryTool';
import { MemoryEngine } from '../memory/MemoryEngine';
import { SentenceChunker } from '../voice/SentenceChunker';
import { LocalTTSEngine } from '../voice/LocalTTSEngine';
import { SkillRegistry } from '../skills/SkillRegistry';
import { IntentRouter } from '../agent/IntentRouter';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import type { ToolCallPayload } from '../../types/tools';

export class AIOrchestrator {
  private toolRegistry = new ToolRegistry();
  private runtime = RuntimeFactory.getRuntime();
  private tts = new LocalTTSEngine();

  constructor() {
    this.toolRegistry.registerTool(AlarmTool);
    this.toolRegistry.registerTool(DeviceStatusTool);
    this.toolRegistry.registerTool(TorchTool);
    this.toolRegistry.registerTool(NotesTool);
    this.toolRegistry.registerTool(CalendarTool);
    this.toolRegistry.registerTool(DeleteEventTool);
    this.toolRegistry.registerTool(MemoryTool);
  }

  getRegistry(): ToolRegistry {
    return this.toolRegistry;
  }

  private speakIfVoice(message: string, isVoiceInput: boolean, session: any, _timeoutMs = 1500) {
    if (isVoiceInput && useSettingsStore.getState().audioFeedbackEnabled) {
      session.setStatus('SPEAKING');
      this.tts.speak(message, () => {
        if (useVoiceSessionStore.getState().status === 'SPEAKING') session.setStatus('IDLE');
        session.setActiveTool(null);
      });
    } else {
      session.setStatus('IDLE');
      session.setActiveTool(null);
    }
  }

  async processUtterance(
    userInput: string,
    isConfirmedByUser = false,
    isVoiceInput = false,
    onResponseToken?: (token: string) => void
  ): Promise<string> {
    const session = useVoiceSessionStore.getState();
    const memory = useMemoryStore.getState();
    const audit = usePrivacyAuditStore.getState();

    session.setStatus('THINKING');
    session.resetStreamingResponse();

    // 0. Neutralize adversarial prompt injection and ChatML delimiter escaping (DOC-SEC-005)
    const { sanitized, wasManipulated } = PromptSanitizer.sanitizeUserInput(userInput);
    if (wasManipulated) {
      audit.logEvent('SECURITY_VIOLATION', `Prompt injection pattern detected and sanitized: "${userInput}"`);
    }

    audit.logEvent('MIC_ACCESS', `Transcribed utterance locally: "${sanitized}"`);

    // 1. App Control & Intent Recognition (YouTube, WhatsApp, Telegram, Google, Music, Maps, Phone)
    const appIntent = IntentRouter.getInstance().parseIntent(sanitized);
    if (appIntent) {
      if (appIntent.clarificationQuestion) {
        session.resetStreamingResponse();
        session.appendStreamingResponse(appIntent.clarificationQuestion);
        this.speakIfVoice(appIntent.clarificationQuestion, isVoiceInput, session);
        return appIntent.clarificationQuestion;
      }

      if (appIntent.actionPayload) {
        const payload = appIntent.actionPayload;
        useAgentActionStore.getState().setActiveAction(payload);
        audit.logEvent('TOOL_EXEC', `App Control Intent: [${payload.app}] -> ${payload.action} (Risk: ${payload.riskLevel})`);

        if (payload.requiresConfirmation && !isConfirmedByUser) {
          useAgentActionStore.getState().setPendingAction(payload);
          const confirmMsg = payload.confirmationPrompt || `Please confirm: ${payload.title}.`;
          session.setStatus('IDLE');
          session.resetStreamingResponse();
          session.appendStreamingResponse(confirmMsg);
          if (useSettingsStore.getState().audioFeedbackEnabled) {
            this.tts.speak(confirmMsg);
          }
          return confirmMsg;
        }

        // Low risk or confirmed action: execute immediately
        session.setStatus('EXECUTING_TOOL');
        useAgentActionStore.getState().updateActionState(payload.id, 'EXECUTING');

        const result = await IntentRouter.getInstance().executeAction(payload);
        const outcomeState = result.success ? 'SUCCESS' : 'FAILED';
        useAgentActionStore.getState().updateActionState(payload.id, outcomeState, result.success ? undefined : result.message);

        session.resetStreamingResponse();
        session.appendStreamingResponse(result.message);
        this.speakIfVoice(result.message, isVoiceInput, session);
        return result.message;
      }
    }

    // 2. High-confidence deterministic Skill & Intent Router across all 14 skills
    const intent = SkillRegistry.getInstance().classifyIntent(sanitized);
    if (intent) {
      session.setStatus('EXECUTING_TOOL');
      session.setActiveTool(intent.skillId);
      audit.logEvent('TOOL_EXEC', `Routed intent to skill [${intent.skillId}] action "${intent.action}"`);

      const res = await SkillRegistry.getInstance().executeSkill(intent.skillId, intent.action, intent.params);
      let finalMessage = res.message;

      // Handle multi-step chained workflow (e.g., "...and remind me tomorrow at 8 AM")
      if (sanitized.toLowerCase().includes('and remind me') && intent.skillId !== 'reminders') {
        const remMatch = sanitized.match(/and remind me\s*(?:to\s*)?(.*?)(?:\s+(?:at|in|tomorrow)\s+(.*))?$/i);
        const remTitle = remMatch ? remMatch[1].trim() : 'Follow-up';
        const remTime = remMatch && remMatch[2] ? remMatch[2].trim() : 'at 8 AM tomorrow';
        const remRes = await SkillRegistry.getInstance().executeSkill('reminders', 'create', {
          title: remTitle,
          dueTime: remTime,
        });
        finalMessage += `\n\n⏰ ${remRes.message}`;
      }

      session.resetStreamingResponse();
      session.appendStreamingResponse(finalMessage);
      this.speakIfVoice(finalMessage, isVoiceInput, session);
      return finalMessage;
    }

    // 2. Direct explicit memory intent fallback
    const memoryIntent = MemoryEngine.extractMemoryIntent(sanitized);
    if (memoryIntent.isMemoryIntent) {
      memory.addMemory(memoryIntent.factText, 'personal_fact');
      audit.logEvent('TOOL_EXEC', `Extracted & committed memory: "${memoryIntent.factText}"`);

      session.setStatus('SPEAKING');
      const ack = `I have remembered that ${memoryIntent.factText}.`;
      session.resetStreamingResponse();
      session.appendStreamingResponse(ack);

      setTimeout(() => {
        session.setStatus('IDLE');
      }, 1200);
      return ack;
    }

    // 2. Query & rank relevant memories using hybrid BM25 + cosine scoring
    const candidateMemories = memory.memories;
    const relevantMemories = MemoryEngine.rankMemories(sanitized, candidateMemories, 3);
    if (relevantMemories.length > 0) {
      audit.logEvent('MEMORY_READ', `Injected ${relevantMemories.length} ranked memories into context`);
    }

    // 3. Assemble prompt with token budgeting and sanitized input
    const prompt = PromptBuilder.buildPrompt(
      sanitized,
      relevantMemories,
      this.toolRegistry.getSchemasDescription()
    );

    // 4. Setup sentence chunker for TTS pipelining
    const chunker = new SentenceChunker((sentence) => {
      // Streamed directly to local TTS engine
      console.log(`[TTS Pipeline] Synthesizing sentence chunk: "${sentence}"`);
    });

    // 5. Execute local AI inference
    let fullText = '';
    let previewMode: 'pending' | 'text' | 'structured' = 'pending';
    let previewBuffer = '';
    try {
      fullText = await this.runtime.generate(prompt, {
        onToken: (token) => {
          session.appendStreamingResponse(token);
          chunker.appendToken(token);
          if (!onResponseToken || previewMode === 'structured') return;
          if (previewMode === 'text') {
            onResponseToken(token);
            return;
          }
          previewBuffer += token;
          const firstVisibleChar = previewBuffer.trimStart()[0];
          if (firstVisibleChar === '{') {
            previewMode = 'structured';
          } else if (firstVisibleChar) {
            previewMode = 'text';
            onResponseToken(previewBuffer);
            previewBuffer = '';
          }
        },
      });
      chunker.flush();
    } catch (e: any) {
      const errMsg = e.message || 'Inference error';
      session.setError(errMsg);
      return `Error: ${errMsg}`;
    }

    // 6. Inspect if output contains a structured JSON tool call
    const toolCall = this.extractToolCall(fullText);

    if (toolCall) {
      session.setStatus('EXECUTING_TOOL');
      session.setActiveTool(toolCall.tool);

      try {
        const targetTool = this.toolRegistry.getTool(toolCall.tool);
        const securityTier = targetTool?.securityTier || 2;

        const result = await this.toolRegistry.execute(toolCall, {
          sessionId: `sess-${Date.now()}`,
          timestamp: Date.now(),
          isConfirmedByUser: securityTier < 3 ? true : isConfirmedByUser,
        });

        session.addToolInvocation({
          id: `inv-${Date.now()}`,
          toolName: toolCall.tool,
          parameters: toolCall.params,
          result,
          status: 'success',
          securityTier,
          executedAt: Date.now(),
        });

        audit.logEvent('TOOL_EXEC', `Executed tool ${toolCall.tool} successfully`);

        // Generate contextual spoken and displayed response
        let confirmationMsg = '';
        if (toolCall.tool === 'get_battery') {
          const resObj = typeof result === 'string' ? JSON.parse(result) : result;
          if (resObj && typeof resObj.batteryLevel === 'number') {
            confirmationMsg = `Your device battery is currently at ${resObj.batteryLevel}%${resObj.isCharging ? ' (charging)' : ''}.`;
          } else {
            confirmationMsg = resObj?.error || resObj?.message || 'Battery status is currently unavailable.';
          }
        } else if (toolCall.tool === 'set_alarm') {
          if (result?.status === 'success' && result?.message) {
            confirmationMsg = result.message;
          } else {
            const formattedMinutes = (toolCall.params.minutes ?? 0).toString().padStart(2, '0');
            confirmationMsg = `Alarm set for ${toolCall.params.hour ?? 0}:${formattedMinutes}${toolCall.params.label ? ` (${toolCall.params.label})` : ''}.`;
          }
        } else if (toolCall.tool === 'toggle_torch') {
          const isEnabled = result?.torchEnabled !== undefined ? result.torchEnabled : toolCall.params.enabled;
          confirmationMsg = `Flashlight is now turned ${isEnabled ? 'ON' : 'OFF'}.`;
        } else if (toolCall.tool === 'create_note') {
          confirmationMsg = result?.message || `Saved note "${toolCall.params.title}": ${toolCall.params.content}`;
        } else if (toolCall.tool === 'create_calendar_event') {
          confirmationMsg = result?.message || `Event "${toolCall.params.title}" added to your local calendar.`;
        } else if (toolCall.tool === 'delete_calendar_event') {
          confirmationMsg = result?.message || `Calendar event "${toolCall.params.eventId}" deleted.`;
        } else if (toolCall.tool === 'save_memory') {
          confirmationMsg = `Remembered: "${toolCall.params.fact}".`;
        } else {
          confirmationMsg = result?.message || `Action completed: ${toolCall.tool.replace(/_/g, ' ')}.`;
        }

        session.resetStreamingResponse();
        session.appendStreamingResponse(confirmationMsg);
        this.speakIfVoice(confirmationMsg, isVoiceInput, session);
        return confirmationMsg;
      } catch (err: any) {
        const toolErr = `Tool execution failed: ${err.message}`;
        session.setError(toolErr);
        audit.logEvent('TOOL_EXEC', `Tool execution rejected/failed: ${err.message}`);
        return toolErr;
      }
    } else {
      this.speakIfVoice(fullText, isVoiceInput, session, 1000);
      return fullText;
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
