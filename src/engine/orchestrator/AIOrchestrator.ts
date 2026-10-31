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
import { MemoryEngine } from '../memory/MemoryEngine';
import { ContextManager, CURRENT_PROJECT_ID } from '../memory/ContextManager';
import { SentenceChunker } from '../voice/SentenceChunker';
import { LocalTTSEngine } from '../voice/LocalTTSEngine';
import { NativeSpeechEngine } from '../voice/NativeSpeechEngine';
import { SkillRegistry } from '../skills/SkillRegistry';
import { IntentRouter } from '../agent/IntentRouter';
import { DialogueIntentClassifier } from '../agent/DialogueIntentClassifier';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { hydrateMemoryStore, useMemoryStore } from '../../state/useMemoryStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import type { ToolCallPayload } from '../../types/tools';

export class AIOrchestrator {
  private toolRegistry = new ToolRegistry();
  private runtime = RuntimeFactory.getRuntime();
  private tts = new LocalTTSEngine();
  private turnVersion = 0;

  constructor() {
    this.toolRegistry.registerTool(AlarmTool);
    this.toolRegistry.registerTool(DeviceStatusTool);
    this.toolRegistry.registerTool(TorchTool);
    this.toolRegistry.registerTool(NotesTool);
    this.toolRegistry.registerTool(CalendarTool);
    this.toolRegistry.registerTool(DeleteEventTool);
  }

  getRegistry(): ToolRegistry {
    return this.toolRegistry;
  }

  async interruptForBargeIn(): Promise<void> {
    this.turnVersion += 1;
    this.tts.cancelStreamingSpeech();
    await Promise.all([this.tts.stop(), this.runtime.cancel()]);
  }

  private speakIfVoice(message: string, isVoiceInput: boolean, session: any, _timeoutMs = 1500) {
    if (isVoiceInput && useSettingsStore.getState().audioFeedbackEnabled) {
      session.setStatus('SPEAKING');
      this.tts.speak(message, () => {
        // TTS completion also opens the short voice follow-up window. Do not
        // overwrite its STARTING/LISTENING state with IDLE.
        if (useVoiceSessionStore.getState().status === 'SPEAKING' &&
            NativeSpeechEngine.getInstance().getState() === 'IDLE') session.setStatus('IDLE');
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
    const turnVersion = ++this.turnVersion;
    const session = useVoiceSessionStore.getState();
    const audit = usePrivacyAuditStore.getState();

    session.setStatus('THINKING');
    session.resetStreamingResponse();

    // 0. Neutralize adversarial prompt injection and ChatML delimiter escaping (DOC-SEC-005)
    const { sanitized, wasManipulated } = PromptSanitizer.sanitizeUserInput(userInput);
    if (wasManipulated) {
      audit.logEvent('SECURITY_VIOLATION', 'Prompt injection pattern detected and sanitized; content omitted from audit log.');
    }

    audit.logEvent('MIC_ACCESS', 'User input received for local processing; content omitted from audit log.');

    // Enforce biometric app lock on sensitive data & actions
    const isAppLocked = useBiometricAuthStore.getState().isLocked;
    const memoryCommand = MemoryEngine.parseCommand(sanitized);

    if (isAppLocked && (memoryCommand || /^(?:what is my name|who am i|what do you know|what do you remember)/i.test(sanitized))) {
      const lockedMsg = 'The app is locked with biometric security. Please unlock the app to access private memories.';
      session.appendStreamingResponse(lockedMsg);
      this.speakIfVoice(lockedMsg, isVoiceInput, session);
      return lockedMsg;
    }

    // Memory writes, deletions, and listings require an explicit user command.
    if (!useMemoryStore.getState().hydrated) await hydrateMemoryStore();
    const memory = useMemoryStore.getState();
    if (memoryCommand) {
      const activeConversationId = useConversationStore.getState().activeConversationId || undefined;
      let message: string;
      if (memoryCommand.type === 'remember') {
        if (memoryCommand.scope === 'conversation' && !activeConversationId) {
          message = 'Open a chat before saving conversation memory.';
          session.appendStreamingResponse(message);
          this.speakIfVoice(message, isVoiceInput, session);
          return message;
        }
        const recentUserMessage = useConversationStore.getState().activeMessages.slice().reverse().find((item) =>
          item.sender === 'user' && item.text.trim() && item.text.trim() !== sanitized.trim());
        const fact = memoryCommand.fact === 'this' ? recentUserMessage?.text : memoryCommand.fact;
        const category = MemoryEngine.inferCategory(fact || '');
        const saved = fact ? memory.addMemory(fact, category, {
          scope: memoryCommand.scope,
          kind: MemoryEngine.inferKind(fact),
          projectId: memoryCommand.scope === 'project' ? CURRENT_PROJECT_ID : undefined,
          conversationId: memoryCommand.scope === 'conversation' ? activeConversationId : undefined,
          confidence: 1,
          importance: memoryCommand.scope === 'global' ? 0.95 : 0.85,
          source: 'explicit_user',
          lifetime: memoryCommand.scope === 'project' || memoryCommand.scope === 'conversation' ? 'long_term' : 'permanent',
        }) : undefined;
        message = saved ? `I’ll remember that ${saved.factText} in ${saved.scope} memory.` :
          !fact ? 'I don’t see the item to save in this chat. What should I remember?' :
          memory.storageError ? 'The encrypted memory vault is unavailable, so I did not save that.' :
          !memory.hydrated ? 'The memory vault is still opening. Please try again in a moment.' : 'Memory is turned off, so I did not save that.';
        audit.logEvent('TOOL_EXEC', `${memoryCommand.scope} memory saved by explicit user request`);
      } else if (memoryCommand.type === 'do_not_remember') {
        message = 'Understood. I won’t save that as a memory.';
      } else if (memoryCommand.type === 'list') {
        const records = memory.memories.filter((item) => item.isActive && item.scope === memoryCommand.scope &&
          (item.scope !== 'project' || item.projectId === CURRENT_PROJECT_ID) &&
          (item.scope !== 'conversation' || item.conversationId === activeConversationId));
        message = records.length
          ? `Here is what I remember about ${memoryCommand.scope === 'global' ? 'you' : `this ${memoryCommand.scope}`} :\n${records.map((item) => `• ${item.factText}`).join('\n')}`
          : `I don’t have any ${memoryCommand.scope} memories saved.`;
      } else if (memoryCommand.type === 'clear') {
        try {
          if (memoryCommand.scope === 'all') await memory.clearAll();
          else {
            const targetScope = memoryCommand.scope;
            const targetId = targetScope === 'project' ? CURRENT_PROJECT_ID : activeConversationId;
            const ids = memory.memories.filter((item) => item.scope === targetScope &&
              (targetScope !== 'project' || item.projectId === targetId) &&
              (targetScope !== 'conversation' || item.conversationId === targetId)).map((item) => item.id);
            await memory.deleteMemories(ids);
          }
          message = memoryCommand.scope === 'all' ? 'All saved memories were deleted from this device.' : `Memories for this ${memoryCommand.scope} were deleted.`;
          audit.logEvent('TOOL_EXEC', `Cleared ${memoryCommand.scope} memory by explicit user request`);
        } catch {
          message = 'I could not securely finish deleting the memory. The vault shows an error in Memory settings.';
        }
      } else {
        const query = memoryCommand.query.toLowerCase();
        const candidates = query ? memory.memories.filter((item) => item.isActive &&
          (item.scope === 'global' || (item.scope === 'project' && item.projectId === CURRENT_PROJECT_ID) ||
            (item.scope === 'conversation' && item.conversationId === activeConversationId)) &&
          (item.factText.toLowerCase().includes(query) || query.includes(item.factText.toLowerCase()) ||
            query.split(/\s+/).filter((term) => term.length > 2).some((term) => item.factText.toLowerCase().includes(term)))) : [];
        if (candidates.length === 1) {
          try {
            await memory.deleteMemories([candidates[0].id]);
            message = 'Forgot that memory.';
          } catch {
            message = 'I could not securely finish deleting that memory. The vault shows an error in Memory settings.';
          }
        } else if (candidates.length > 1) message = 'I found more than one matching memory. Please tell me which fact to forget.';
        else message = query ? 'I couldn’t find a matching saved memory, so nothing was deleted.' : 'Which saved memory would you like me to forget?';
        audit.logEvent('TOOL_EXEC', `Forget request matched ${candidates.length} saved records`);
      }
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      if (!isVoiceInput) session.setStatus('IDLE');
      return message;
    }

    // Name recall is a direct profile-memory lookup so the local model cannot
    // replace a saved answer with a generic or invented name.
    if (/^(?:what(?:'s|’s| is) my name(?: again)?|who am i|do you (?:know|remember) my name)\??$/i.test(sanitized.trim())) {
      const savedName = memory.memories
        .filter((item) => item.isActive && item.scope === 'global' && item.category === 'PROFILE')
        .map((item) => MemoryEngine.extractPersonalName(item.factText))
        .find((name): name is string => !!name);
      const message = savedName
        ? `Your name is ${savedName}.`
        : memory.memoryEnabled
          ? 'I don’t have your name saved yet. Tell me “My name is …” and I can remember it.'
          : 'Saved memory is off, so I don’t have your name to recall.';
      if (savedName) audit.logEvent('MEMORY_READ', 'Retrieved saved profile name for a direct recall question');
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      return message;
    }

    // Automatically retain durable statements from user chat and voice.
    const autoMemories = MemoryEngine.extractAutoMemoryCandidates(sanitized);
    const autoMemoryConversationId = useConversationStore.getState().activeConversationId || undefined;
    if (autoMemories.length > 0 && memory.memoryEnabled && memory.hydrated && !memory.storageError) {
      for (const autoMemory of autoMemories) {
        if (autoMemory.scope === 'conversation' && !autoMemoryConversationId) continue;
        const saved = memory.addMemory(autoMemory.factText, autoMemory.category, {
          scope: autoMemory.scope,
          projectId: autoMemory.scope === 'project' ? CURRENT_PROJECT_ID : undefined,
          conversationId: autoMemory.scope === 'conversation' ? autoMemoryConversationId : undefined,
          kind: autoMemory.kind,
          confidence: autoMemory.confidence,
          importance: autoMemory.importance,
          source: 'conversation_inference',
          lifetime: 'long_term',
        });
        if (saved) audit.logEvent('TOOL_EXEC', `A durable ${autoMemory.category.toLowerCase()} memory was automatically saved from conversation`);
      }
    }

    const statedName = MemoryEngine.extractPersonalName(sanitized);
    if (statedName) {
      const savedName = memory.memories.find((item) => item.isActive && item.scope === 'global' &&
        item.category === 'PROFILE' && MemoryEngine.extractPersonalName(item.factText) === statedName);
      const message = savedName
        ? `Got it. I’ll remember your name is ${statedName}.`
        : memory.storageError
          ? 'I heard your name, but the encrypted memory vault is unavailable, so I could not save it.'
          : !memory.memoryEnabled
            ? 'I heard your name, but saved memory is off. Turn it on in Settings to have me remember it.'
            : 'I heard your name, but could not save it. Please check Saved memory in Settings.';
      if (savedName) audit.logEvent('TOOL_EXEC', 'Saved user name to global profile memory');
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      return message;
    }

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

        const result = await IntentRouter.getInstance().executeAction(payload, isConfirmedByUser);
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
      if (isAppLocked && ['phone', 'sms', 'whatsapp', 'notes', 'file_search', 'contacts'].includes(intent.skillId)) {
        const lockedMsg = 'Biometric authentication is required to access sensitive tools. Please unlock the app.';
        session.resetStreamingResponse();
        session.appendStreamingResponse(lockedMsg);
        this.speakIfVoice(lockedMsg, isVoiceInput, session);
        return lockedMsg;
      }

      const permissionKey: Partial<Record<typeof intent.skillId, keyof ReturnType<typeof useSettingsStore.getState>['appPermissions']>> = {
        whatsapp: 'whatsapp', phone: 'phone', sms: 'sms', device_commands: 'system',
      };
      const permissionName = permissionKey[intent.skillId];
      const appPermission = permissionName
        ? useSettingsStore.getState().appPermissions[permissionName]
        : 'FULL';
      if (appPermission === 'BLOCKED') {
        const message = `${intent.skillId.replace(/_/g, ' ')} actions are blocked in App Permissions settings.`;
        session.resetStreamingResponse();
        session.appendStreamingResponse(message);
        this.speakIfVoice(message, isVoiceInput, session);
        return message;
      }
      session.setStatus('EXECUTING_TOOL');
      session.setActiveTool(intent.skillId);
      audit.logEvent('TOOL_EXEC', `Routed intent to skill [${intent.skillId}] action "${intent.action}"`);

      const res = await SkillRegistry.getInstance().executeSkill(intent.skillId, intent.action, intent.params, {
        sessionId: `skill-${Date.now()}`,
        timestamp: Date.now(),
        isConfirmedByUser,
      });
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

    // 2. Build compact in-chat context and retrieve only scoped, relevant saved memory.
    const conversation = useConversationStore.getState();
    const context = ContextManager.build(sanitized, conversation.activeMessages, conversation.activeConversationId);
    const relevantMemories = context.memories;
    if (relevantMemories.length > 0) {
      audit.logEvent('MEMORY_READ', `Injected ${relevantMemories.length} ranked memories into context`);
    }

    // 3. Assemble prompt with token budgeting and sanitized input
    const prompt = PromptBuilder.buildPrompt(
      sanitized,
      relevantMemories,
      this.toolRegistry.getSchemasDescription(),
      context.recentMessages
    );

    // 4. Start local speech as soon as a complete response sentence is ready.
    const streamSpeech = isVoiceInput && useSettingsStore.getState().audioFeedbackEnabled;
    if (streamSpeech) {
      await this.tts.beginStreamingSpeech(() => {
        if (useVoiceSessionStore.getState().status === 'SPEAKING') session.setStatus('IDLE');
        session.setActiveTool(null);
      });
    }
    let previewMode: 'pending' | 'text' | 'structured' = 'pending';
    let previewBuffer = '';
    const chunker = new SentenceChunker((sentence) => {
      if (!streamSpeech) return;
      session.setStatus('SPEAKING');
      this.tts.enqueueStreamingSpeech(sentence);
    });

    // 5. Execute local AI inference
    let fullText = '';
    try {
      fullText = await this.runtime.generate(prompt, {
        onToken: (token) => {
          if (turnVersion !== this.turnVersion) return;
          session.appendStreamingResponse(token);
          if (previewMode === 'structured') return;
          if (previewMode === 'text') {
            onResponseToken?.(token);
            chunker.appendToken(token);
            return;
          }
          previewBuffer += token;
          const firstVisibleChar = previewBuffer.trimStart()[0];
          if (firstVisibleChar === '{') {
            previewMode = 'structured';
          } else if (firstVisibleChar) {
            previewMode = 'text';
            onResponseToken?.(previewBuffer);
            chunker.appendToken(previewBuffer);
            previewBuffer = '';
          }
        },
      });
      if (turnVersion !== this.turnVersion) return '';
      chunker.flush();
    } catch (e: any) {
      if (turnVersion !== this.turnVersion) return '';
      if (streamSpeech) this.tts.finishStreamingSpeech();
      const errMsg = e.message || 'Inference error';
      session.setError(errMsg);
      return `Error: ${errMsg}`;
    }

    // 6. Inspect if output contains a structured JSON tool call
    const toolCall = this.extractToolCall(fullText);

    if (toolCall) {
      if (streamSpeech) this.tts.cancelStreamingSpeech();
      const noteCreateAlias = ['note', 'notes', 'save_note', 'add_note', 'create_note'].includes(toolCall.tool.trim().toLowerCase());
      const runNotesCreate = toolCall.tool === 'run_skill' && toolCall.params?.skillId === 'notes' && toolCall.params?.action === 'create';
      if ((noteCreateAlias || runNotesCreate) && !DialogueIntentClassifier.isExplicitNoteCreateRequest(sanitized)) {
        // A small local model can over-select tools. Correct the false positive
        // with a text-only pass; never let a mere note mention write user data.
        session.resetStreamingResponse();
        const recentDialogue = context.recentMessages.slice(-6).map((item) => `${item.sender === 'user' ? 'User' : 'Assistant'}: ${item.text}`).join('\n');
        const textOnlyPrompt = `<|im_start|>system\nYou are a private offline assistant. Answer the user's actual question briefly in plain text. Do not create, search, list, or edit notes. A note action was not requested. For a simple question, use one or two sentences.\nRecent conversation:\n${recentDialogue || 'None.'}\n<|im_end|>\n<|im_start|>user\n${sanitized}\n<|im_end|>\n<|im_start|>assistant\n`;
        try {
          const reply = await this.runtime.generate(textOnlyPrompt, {
            onToken: (token) => {
              session.appendStreamingResponse(token);
              onResponseToken?.(token);
            },
          });
          if (!this.extractToolCall(reply) && reply.trim()) {
            this.speakIfVoice(reply.trim(), isVoiceInput, session);
            return reply.trim();
          }
        } catch (error) {
          console.warn('[AIOrchestrator] Could not correct an unrequested note action:', error);
        }
        const safeReply = 'I haven’t created a note. Nothing was saved.';
        session.resetStreamingResponse();
        session.appendStreamingResponse(safeReply);
        this.speakIfVoice(safeReply, isVoiceInput, session);
        return safeReply;
      }
      session.setStatus('EXECUTING_TOOL');
      session.setActiveTool(toolCall.tool);

      try {
        const targetTool = this.toolRegistry.getTool(toolCall.tool);
        const requestedSkillId = toolCall.tool === 'run_skill' ? toolCall.params?.skillId : undefined;
        const requestedSkill = typeof requestedSkillId === 'string'
          ? SkillRegistry.getInstance().getAllSkills().find((skill) => skill.id === requestedSkillId)
          : undefined;
        const securityTier = targetTool?.securityTier ?? requestedSkill?.securityTier ?? 2;

        const result = await this.toolRegistry.execute(toolCall, {
          sessionId: `sess-${Date.now()}`,
          timestamp: Date.now(),
          isConfirmedByUser,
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
      if (streamSpeech) this.tts.finishStreamingSpeech();
      else this.speakIfVoice(fullText, isVoiceInput, session, 1000);
      return fullText;
    }
  }

  private extractToolCall(text: string): ToolCallPayload | null {
    const start = text.indexOf('{');
    if (start < 0) return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < text.length; index++) {
      const char = text[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) {
        try {
          const candidate = JSON.parse(text.slice(start, index + 1));
          if (candidate && typeof candidate.tool === 'string' && candidate.params && typeof candidate.params === 'object') return candidate;
        } catch { return null; }
      }
    }
    return null;
  }
}
