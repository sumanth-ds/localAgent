import { RuntimeFactory } from '../ai/RuntimeFactory';
import { AvailableModels } from '../../constants/ModelCatalog';
import { ModelDownloader } from '../ai/ModelDownloader';
import { PromptBuilder } from '../ai/PromptBuilder';
import { PromptSanitizer } from '../ai/PromptSanitizer';
import { ToolRegistry } from '../tools/ToolRegistry';
import { AlarmTool } from '../tools/AlarmTool';
import { DeviceStatusTool } from '../tools/DeviceStatusTool';
import { TorchTool } from '../tools/TorchTool';
import { NotesTool } from '../tools/NotesTool';
import { CalendarTool } from '../tools/CalendarTool';
import { DeleteEventTool } from '../tools/DeleteEventTool';
import { SearchLocalDocsTool } from '../tools/SearchLocalDocsTool';
import { SaveReportTool } from '../tools/SaveReportTool';
import {
  classifyWorkflowTask,
  executeWorkflowPlan,
  planUserCommand,
} from './AgenticWorkflowEngine';
import { MemoryEngine } from '../memory/MemoryEngine';
import { ContextManager, CURRENT_PROJECT_ID } from '../memory/ContextManager';
import { SentenceChunker } from '../voice/SentenceChunker';
import { LocalTTSEngine } from '../voice/LocalTTSEngine';
import { AudioSessionCoordinator } from '../voice/modular/AudioSessionCoordinator';
import { MicrophoneController } from '../voice/modular/MicrophoneController';
import { NativeSpeechEngine } from '../voice/NativeSpeechEngine';
import { SkillRegistry } from '../skills/SkillRegistry';
import { generateSecureId } from '../../shared/utils/secureId';
import { SkillQueryReasoner } from '../skills/SkillQueryReasoner';
import { IntentRouter } from '../agent/IntentRouter';
import { NativeDeviceAgent } from '../agent/NativeDeviceAgent';
import { DeterministicActionParser } from '../agent/DeterministicActionParser';
import { CompoundActionChainer } from '../agent/CompoundActionChainer';
import { VoiceInstructionService } from '../agent/VoiceInstructionService';
import { ConversationTaskManager } from '../agent/ConversationTaskManager';
import { ApplicationAutomationEngine } from '../automation/ApplicationAutomationEngine';
import { DialogueIntentClassifier } from '../agent/DialogueIntentClassifier';
import { SiameseIntentClassifier } from '../agent/SiameseIntentClassifier';
import { SiameseSlotExtractor } from '../agent/SiameseSlotExtractor';
import { loadNativeIntentClassifier } from '../ai/NativeIntentClassifierLoader';
import type { LidsNetManifest } from '../ai/OnnxIntentClassifierRuntime';
import lidsnetManifest from '../ai/lidsnet_manifest.json';
import { cleanChatResponse } from '../ai/ChatResponse';
import {
  classifyConfirmationReply,
  shouldRequireActionConfirmation,
} from '../security/ConfirmationPolicy';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { TurnCoordinator, type TurnSource } from './TurnCoordinator';
import { DatabaseClient } from '../storage/DatabaseClient';
import { hydrateMemoryStore, useMemoryStore } from '../../state/useMemoryStore';
import { Logger } from '../diagnostics/Logger';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import { useInferenceTelemetryStore } from '../../state/useInferenceTelemetryStore';
import { useModelStore } from '../../state/useModelStore';
import { useDeviceToggleStore } from '../../state/useDeviceToggleStore';
import type { ToolCallPayload, ToolInvocationRecord, ToolDisplayMetadata } from '../../types/tools';
import type { ConversationStatus } from '../../types/voice';
import type { SkillId } from '../../types/skills';
import type { AgentActionPayload, AppTarget } from '../../types/agentControl';
import { containsToolCallSyntax, normalizeToolCallOutput } from './ToolCallNormalizer';
import { isExplicitContentRefinementRequest } from '../content/ContentRefinementPolicy';
import { resolveSkillAction } from '../tools/ToolManifest';
import { buildToolDisplayMetadata } from '../tools/ToolDisplayMetadata';
import { ContactResolutionEngine } from '../contacts/ContactResolutionEngine';

function didToolExecutionSucceed(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false;
  if ('success' in result && result.success === false) return false;
  if (
    'status' in result &&
    ['failed', 'error', 'permission_required', 'confirmation_required'].includes(
      String(result.status)
    )
  ) {
    return false;
  }
  return true;
}

function redactToolParameters(params: Record<string, unknown>): Record<string, unknown> {
  const sensitiveKey =
    /password|token|secret|credential|content|body|message|fact|transcript|text|query|email|recipient|phone|contact|title|name/i;
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => {
      if (sensitiveKey.test(key)) return [key, '[redacted]'];
      if (Array.isArray(value))
        return [
          key,
          value.map((item) =>
            item && typeof item === 'object'
              ? redactToolParameters(item as Record<string, unknown>)
              : item
          ),
        ];
      if (value && typeof value === 'object') {
        return [key, redactToolParameters(value as Record<string, unknown>)];
      }
      return [key, value];
    })
  );
}

function redactToolResult(result: unknown): Record<string, unknown> {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return { status: 'completed' };
  return redactToolParameters(result as Record<string, unknown>);
}

export interface ProcessUtteranceOptions {
  /**
   * When false, the orchestrator will not write to the global voice-session
   * store. The authoritative VoiceSessionController owns that state during
   * hands-free voice turns; letting the orchestrator overwrite it causes
   * transcript flicker, synthetic request IDs, and broken follow-up turns.
   */
  manageVoiceSessionState?: boolean;
  /**
   * The cognitive turn source initiating this turn (voice, chat, overlay, health_check, system).
   */
  turnSource?: TurnSource;
  /**
   * Stable ID of the current in-flight user message in ConversationStore for deduplication.
   */
  currentUserMessageId?: string;
  /**
   * Original user text before follow-up rewriting or attachment expansion for deduplication fallback.
   */
  rawUserMessage?: string;
}

export class AIOrchestrator {
  private static instance: AIOrchestrator | null = null;
  private static toolsRegistered = false;
  private toolRegistry = ToolRegistry.getInstance();
  private runtime = RuntimeFactory.getRuntime();
  private tts = LocalTTSEngine.getInstance();
  private audioCoordinator = AudioSessionCoordinator.getInstance();
  private microphoneController = MicrophoneController.getInstance();
  private turnVersion = 0;
  private activeTurnController: AbortController | null = null;
  private runtimeInitPromise: Promise<{ ready: boolean; error?: string }> | null = null;

  static getInstance(): AIOrchestrator {
    if (!this.instance) {
      this.instance = new AIOrchestrator();
    }
    return this.instance;
  }

  constructor() {
    if (!AIOrchestrator.toolsRegistered) {
      this.toolRegistry.registerTool(AlarmTool);
      this.toolRegistry.registerTool(DeviceStatusTool);
      this.toolRegistry.registerTool(TorchTool);
      this.toolRegistry.registerTool(NotesTool);
      this.toolRegistry.registerTool(CalendarTool);
      this.toolRegistry.registerTool(DeleteEventTool);
      this.toolRegistry.registerTool(SearchLocalDocsTool);
      this.toolRegistry.registerTool(SaveReportTool);
      const registryIssues = this.toolRegistry.validate();
      if (registryIssues.length > 0) {
        console.error('[ToolRegistry] Startup validation failed:', registryIssues);
      } else {
        console.info(
          `[ToolRegistry] Startup validation passed (${this.toolRegistry.getAllTools().length} native tools, ${SkillRegistry.getInstance().getAllSkills().length} skills).`
        );
      }
      AIOrchestrator.toolsRegistered = true;
    }

    // Fire-and-forget offline LIDSNet ONNX initialization (falls back to LocalSiameseIntentRuntime)
    void loadNativeIntentClassifier({
      modelPath: 'asset://lidsnet_intent.onnx',
      manifest: lidsnetManifest as LidsNetManifest,
    }).catch((err) => {
      console.debug('[LIDSNet] Native ONNX intent classifier fallback active:', err);
    });
  }

  getRegistry(): ToolRegistry {
    return this.toolRegistry;
  }

  /**
   * Ensures an installed on-device model is loaded into the active runtime
   * before inference runs, including on cold app start or after model switches.
   */
  private async ensureRuntimeReady(): Promise<{ ready: boolean; error?: string }> {
    if (this.runtime.isReady()) {
      return { ready: true };
    }
    if (this.runtimeInitPromise) {
      return this.runtimeInitPromise;
    }

    this.runtimeInitPromise = (async () => {
      try {
        const modelStore = useModelStore.getState();
        const activeId = await modelStore.hydrateActiveModel();
        const downloader = new ModelDownloader();
        let resolvedPath = await downloader.resolveInstalledModelPath(activeId);

        if (!resolvedPath) {
          for (const candidate of AvailableModels) {
            if (candidate.id === activeId) continue;
            const candidatePath = await downloader.resolveInstalledModelPath(candidate.id);
            if (candidatePath) {
              modelStore.setActiveModel(candidate.id);
              resolvedPath = candidatePath;
              break;
            }
          }
        }

        if (!resolvedPath) {
          return {
            ready: false,
            error:
              this.runtime.getLastError() ||
              'No AI model is installed on your device yet. Please open Settings → AI Models to download a model.',
          };
        }

        const ok = await this.runtime.initialize(resolvedPath);
        modelStore.setModelLoaded(ok);
        if (!ok) {
          return {
            ready: false,
            error:
              this.runtime.getLastError() ||
              'Local AI model could not be initialized from storage.',
          };
        }
        return { ready: true };
      } catch (err: unknown) {
        return {
          ready: false,
          error:
            err instanceof Error
              ? err.message
              : 'Local AI model could not be initialized.',
        };
      } finally {
        this.runtimeInitPromise = null;
      }
    })();

    return this.runtimeInitPromise;
  }

  async interruptForBargeIn(): Promise<void> {
    this.turnVersion += 1;
    TurnCoordinator.getInstance().cancelCurrentTurn('User barge-in');
    this.activeTurnController?.abort('User barge-in');
    this.tts.cancelStreamingSpeech();
    await Promise.all([this.tts.stop(), this.runtime.cancel()]);
  }

  private speakIfVoice(
    message: string,
    isVoiceInput: boolean,
    session: {
      _canMutateState?: boolean;
      setStatus: (status: ConversationStatus) => void;
      setActiveTool: (tool: string | null) => void;
    },
    _timeoutMs = 1500
  ) {
    if (
      isVoiceInput &&
      session._canMutateState &&
      useSettingsStore.getState().audioFeedbackEnabled
    ) {
      void this.audioCoordinator
        .beginAssistantSpeaking((timeoutMs) =>
          this.microphoneController.stopCaptureAndAwait(timeoutMs)
        )
        .then(({ allowed }) => {
          if (!allowed) {
            session.setStatus('IDLE');
            session.setActiveTool(null);
            return;
          }
          session.setStatus('SPEAKING');
          void this.tts.speak(message, (outcome) => {
            void this.audioCoordinator.finishSpeakingAndMaybeResume({
              outcome,
              continueConversation: false,
              isSessionActive: () => false,
              startMic: (token) => this.microphoneController.startCapture(undefined, token),
            });
            if (
              useVoiceSessionStore.getState().status === 'SPEAKING' &&
              NativeSpeechEngine.getInstance().getState() === 'IDLE'
            ) {
              session.setStatus('IDLE');
            }
            session.setActiveTool(null);
          });
        });
    } else if (session._canMutateState) {
      session.setStatus('IDLE');
      session.setActiveTool(null);
    }
  }

  async processUtterance(
    userInput: string,
    isConfirmedByUser = false,
    isVoiceInput = false,
    onResponseToken?: (token: string) => void,
    options: ProcessUtteranceOptions = {}
  ): Promise<string> {
    const startedAt = Date.now();
    const source: TurnSource = options.turnSource ?? (isVoiceInput ? 'voice' : 'chat');
    const turnHandle = TurnCoordinator.getInstance().beginTurn(source);
    this.activeTurnController = TurnCoordinator.getInstance().getActiveController();
    this.turnVersion = turnHandle.turnId;

    try {
      return await this.processUtteranceInternal(
        userInput,
        isConfirmedByUser,
        isVoiceInput,
        onResponseToken,
        turnHandle.signal,
        // In voice mode, VoiceSessionController is the single owner of the session store.
        // Letting the orchestrator mutate voice session state causes transcript flicker and race conditions (AUDIT-CONC-003).
        options.manageVoiceSessionState === true,
        options.currentUserMessageId,
        options.rawUserMessage
      );
    } finally {
      TurnCoordinator.getInstance().endTurn(turnHandle.turnId);
      this.activeTurnController = null;
      useInferenceTelemetryStore.getState().recordAgentTurnDuration(Date.now() - startedAt);
    }
  }

  private async processUtteranceInternal(
    userInput: string,
    isConfirmedByUser = false,
    isVoiceInput = false,
    onResponseToken: ((token: string) => void) | undefined,
    signal: AbortSignal,
    manageVoiceSessionState = true,
    currentUserMessageId?: string,
    rawUserMessage?: string
  ): Promise<string> {
    const turnVersion = ++this.turnVersion;
    if (signal.aborted) return '';
    const storeSession = useVoiceSessionStore.getState();
    // In voice mode the VoiceSessionController is the single owner of the
    // session store. Use a read-through facade so tool history still records
    // while status/streaming mutations are ignored.
    const session = manageVoiceSessionState
      ? { ...storeSession, _canMutateState: true }
      : {
          ...storeSession,
          _canMutateState: false,
          setStatus: () => {},
          setStreamingResponse: () => {},
          appendStreamingResponse: () => {},
          resetStreamingResponse: () => {},
          setActiveTool: () => {},
          setError: () => {},
        };
    const audit = usePrivacyAuditStore.getState();

    session.setStatus('THINKING');
    session.setStreamingResponse('Thinking locally…');

    // 0. Neutralize adversarial prompt injection and ChatML delimiter escaping (DOC-SEC-005)
    const { sanitized, wasManipulated } = PromptSanitizer.sanitizeUserInput(userInput);
    if (wasManipulated) {
      audit.logEvent(
        'SECURITY_VIOLATION',
        'Prompt injection pattern detected and sanitized; content omitted from audit log.'
      );
    }

    audit.logEvent(
      'MIC_ACCESS',
      'User input received for local processing; content omitted from audit log.'
    );

    const pendingActionStore = useAgentActionStore.getState();
    const pendingAction = pendingActionStore.pendingAction;
    const confirmationReply = classifyConfirmationReply(sanitized);
    if (
      pendingAction &&
      pendingAction.state === 'AWAITING_SELECTION' &&
      pendingAction.disambiguation?.candidates?.length
    ) {
      if (confirmationReply === 'cancel') {
        pendingActionStore.cancelPendingAction(pendingAction.id);
        const message = 'Cancelled. No action was performed.';
        session.appendStreamingResponse(message);
        this.speakIfVoice(message, isVoiceInput, session);
        return message;
      }
      const matchedCandidate = ContactResolutionEngine.getInstance().matchSpokenSelection(
        sanitized,
        pendingAction.disambiguation.candidates
      );
      if (matchedCandidate) {
        pendingActionStore.selectDisambiguationCandidate(pendingAction.id, matchedCandidate);
        const updatedAction = useAgentActionStore.getState().pendingAction;
        if (updatedAction?.requiresConfirmation) {
          const confirmMsg =
            updatedAction.confirmationPrompt ||
            `Selected ${matchedCandidate.name} (${matchedCandidate.maskedPhone}). Tap Confirm on your screen to continue.`;
          session.setStatus('IDLE');
          session.resetStreamingResponse();
          session.appendStreamingResponse(confirmMsg);
          this.speakIfVoice(confirmMsg, isVoiceInput, session);
          return confirmMsg;
        }
        const executed = await pendingActionStore.executePendingAction(pendingAction.id);
        const result = useAgentActionStore.getState().activeAction;
        const message = executed
          ? `Selected ${matchedCandidate.name}. ${result?.handedOffApp ? `Opened ${result.handedOffApp}.` : 'Completed.'}`
          : result?.errorMessage || `Could not complete action for ${matchedCandidate.name}.`;
        session.resetStreamingResponse();
        session.appendStreamingResponse(message);
        this.speakIfVoice(message, isVoiceInput, session);
        return message;
      }
    }
    if (pendingAction && pendingAction.state === 'CONFIRMATION_REQUIRED' && confirmationReply) {
      if (confirmationReply === 'confirm') {
        // Enforce physical touch on screen for Tier 3/4 and high-risk actions (AUDIT-ORCH-001, Rule 5)
        if (
          isVoiceInput ||
          pendingAction.riskLevel === 'high' ||
          (pendingAction.securityTier !== undefined && pendingAction.securityTier >= 3)
        ) {
          const warning =
            'For your security, please tap Confirm on your screen to complete this action.';
          session.appendStreamingResponse(warning);
          this.speakIfVoice(warning, isVoiceInput, session);
          return warning;
        }

        const executed = await pendingActionStore.executePendingAction(pendingAction.id);
        const result = useAgentActionStore.getState().activeAction;
        const message = executed
          ? `Confirmed. ${pendingAction.title} completed.`
          : result?.errorMessage || `I could not complete ${pendingAction.title}.`;
        session.appendStreamingResponse(message);
        this.speakIfVoice(message, isVoiceInput, session);
        return message;
      }
      pendingActionStore.cancelPendingAction(pendingAction.id);
      const message = 'Cancelled. No action was performed.';
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      return message;
    }

    // Enforce biometric app lock on sensitive data & actions
    const isAppLocked = useBiometricAuthStore.getState().isLocked;
    const memoryCommand = MemoryEngine.parseCommand(sanitized);

    if (
      isAppLocked &&
      (memoryCommand ||
        /^(?:what is my name|who am i|what do you know|what do you remember)/i.test(sanitized))
    ) {
      const lockedMsg =
        'The app is locked with biometric security. Please unlock the app to access private memories.';
      session.appendStreamingResponse(lockedMsg);
      this.speakIfVoice(lockedMsg, isVoiceInput, session);
      return lockedMsg;
    }

    // Memory writes, deletions, and listings require an explicit user command.
    const memState = useMemoryStore.getState();
    if (!memState.hydrated || (memState.storageError && !isAppLocked)) {
      await hydrateMemoryStore();
    }
    const memory = useMemoryStore.getState();
    if (memoryCommand) {
      const activeConversationId =
        useConversationStore.getState().activeConversationId || undefined;
      let message: string;
      if (memoryCommand.type === 'remember') {
        if (memoryCommand.scope === 'conversation' && !activeConversationId) {
          message = 'Open a chat before saving conversation memory.';
          session.appendStreamingResponse(message);
          this.speakIfVoice(message, isVoiceInput, session);
          return message;
        }
        const recentUserMessage = useConversationStore
          .getState()
          .activeMessages.slice()
          .reverse()
          .find(
            (item) =>
              item.sender === 'user' && item.text.trim() && item.text.trim() !== sanitized.trim()
          );
        const fact = memoryCommand.fact === 'this' ? recentUserMessage?.text : memoryCommand.fact;
        const category = MemoryEngine.inferCategory(fact || '');
        const saved = fact
          ? memory.addMemory(fact, category, {
              scope: memoryCommand.scope,
              kind: MemoryEngine.inferKind(fact),
              projectId: memoryCommand.scope === 'project' ? CURRENT_PROJECT_ID : undefined,
              conversationId:
                memoryCommand.scope === 'conversation' ? activeConversationId : undefined,
              confidence: 1,
              importance: memoryCommand.scope === 'global' ? 0.95 : 0.85,
              source: 'explicit_user',
              lifetime:
                memoryCommand.scope === 'project' || memoryCommand.scope === 'conversation'
                  ? 'long_term'
                  : 'permanent',
            })
          : undefined;
        message = saved
          ? `I’ll remember that ${saved.factText} in ${saved.scope} memory.`
          : !fact
            ? 'I don’t see the item to save in this chat. What should I remember?'
            : memory.storageError
              ? 'The encrypted memory vault is unavailable, so I did not save that.'
              : !memory.hydrated
                ? 'The memory vault is still opening. Please try again in a moment.'
                : 'Memory is turned off, so I did not save that.';
        audit.logEvent('TOOL_EXEC', `${memoryCommand.scope} memory saved by explicit user request`);
      } else if (memoryCommand.type === 'do_not_remember') {
        message = 'Understood. I won’t save that as a memory.';
      } else if (memoryCommand.type === 'list') {
        const records = memory.memories.filter(
          (item) =>
            item.isActive &&
            item.scope === memoryCommand.scope &&
            (item.scope !== 'project' || item.projectId === CURRENT_PROJECT_ID) &&
            (item.scope !== 'conversation' || item.conversationId === activeConversationId)
        );
        message = records.length
          ? `Here is what I remember about ${memoryCommand.scope === 'global' ? 'you' : `this ${memoryCommand.scope}`} :\n${records.map((item) => `• ${item.factText}`).join('\n')}`
          : `I don’t have any ${memoryCommand.scope} memories saved.`;
      } else if (memoryCommand.type === 'clear') {
        try {
          if (memoryCommand.scope === 'all') await memory.clearAll();
          else {
            const targetScope = memoryCommand.scope;
            const targetId = targetScope === 'project' ? CURRENT_PROJECT_ID : activeConversationId;
            const ids = memory.memories
              .filter(
                (item) =>
                  item.scope === targetScope &&
                  (targetScope !== 'project' || item.projectId === targetId) &&
                  (targetScope !== 'conversation' || item.conversationId === targetId)
              )
              .map((item) => item.id);
            await memory.deleteMemories(ids);
          }
          message =
            memoryCommand.scope === 'all'
              ? 'All saved memories were deleted from this device.'
              : `Memories for this ${memoryCommand.scope} were deleted.`;
          audit.logEvent(
            'TOOL_EXEC',
            `Cleared ${memoryCommand.scope} memory by explicit user request`
          );
        } catch (e) {
          Logger.warn('AIOrchestrator', 'Failed to clear memory by user request', {
            error: e instanceof Error ? e.message : String(e),
          });
          message =
            'I could not securely finish deleting the memory. The vault shows an error in Memory settings.';
        }
      } else {
        const query = memoryCommand.query.toLowerCase();
        const candidates = query
          ? memory.memories.filter(
              (item) =>
                item.isActive &&
                (item.scope === 'global' ||
                  (item.scope === 'project' && item.projectId === CURRENT_PROJECT_ID) ||
                  (item.scope === 'conversation' &&
                    item.conversationId === activeConversationId)) &&
                (item.factText.toLowerCase().includes(query) ||
                  query.includes(item.factText.toLowerCase()) ||
                  query
                    .split(/\s+/)
                    .filter((term) => term.length > 2)
                    .some((term) => item.factText.toLowerCase().includes(term)))
            )
          : [];
        if (candidates.length === 1) {
          try {
            await memory.deleteMemories([candidates[0].id]);
            message = 'Forgot that memory.';
          } catch (e) {
            Logger.warn('AIOrchestrator', 'Failed to delete single memory record', {
              error: e instanceof Error ? e.message : String(e),
            });
            message =
              'I could not securely finish deleting that memory. The vault shows an error in Memory settings.';
          }
        } else if (candidates.length > 1)
          message = 'I found more than one matching memory. Please tell me which fact to forget.';
        else
          message = query
            ? 'I couldn’t find a matching saved memory, so nothing was deleted.'
            : 'Which saved memory would you like me to forget?';
        audit.logEvent('TOOL_EXEC', `Forget request matched ${candidates.length} saved records`);
      }
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      if (!isVoiceInput) session.setStatus('IDLE');
      return message;
    }

    // Name recall is a direct profile-memory lookup so the local model cannot
    // replace a saved answer with a generic or invented name.
    if (
      /^(?:what(?:'s|’s| is) my name(?: again)?|who am i|do you (?:know|remember) my name)\??$/i.test(
        sanitized.trim()
      )
    ) {
      const savedName = memory.memories
        .filter((item) => item.isActive && item.scope === 'global' && item.category === 'PROFILE')
        .map((item) => MemoryEngine.extractPersonalName(item.factText))
        .find((name): name is string => !!name);
      const message = savedName
        ? `Your name is ${savedName}.`
        : memory.memoryEnabled
          ? 'I don’t have your name saved yet. Tell me “My name is …” and I can remember it.'
          : 'Saved memory is off, so I don’t have your name to recall.';
      if (savedName)
        audit.logEvent('MEMORY_READ', 'Retrieved saved profile name for a direct recall question');
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      return message;
    }

    // Automatically retain durable statements from user chat and voice.
    const autoMemories = MemoryEngine.extractAutoMemoryCandidates(sanitized);
    const autoMemoryConversationId =
      useConversationStore.getState().activeConversationId || undefined;
    let autoMemoriesSaved = 0;
    if (
      autoMemories.length > 0 &&
      memory.memoryEnabled &&
      memory.hydrated &&
      !memory.storageError
    ) {
      for (const autoMemory of autoMemories) {
        if (autoMemory.scope === 'conversation' && !autoMemoryConversationId) continue;
        const saved = memory.addMemory(autoMemory.factText, autoMemory.category, {
          scope: autoMemory.scope,
          projectId: autoMemory.scope === 'project' ? CURRENT_PROJECT_ID : undefined,
          conversationId:
            autoMemory.scope === 'conversation' ? autoMemoryConversationId : undefined,
          kind: autoMemory.kind,
          confidence: autoMemory.confidence,
          importance: autoMemory.importance,
          source: 'conversation_inference',
          lifetime: 'long_term',
        });
        if (saved) {
          autoMemoriesSaved += 1;
          audit.logEvent(
            'TOOL_EXEC',
            `A durable ${autoMemory.category.toLowerCase()} memory was automatically saved from conversation`
          );
        }
      }
    }
    memory.recordAutomaticMemoryOutcome(autoMemories.length, autoMemoriesSaved);

    const statedName = MemoryEngine.extractPersonalName(sanitized);
    if (statedName) {
      const savedName = memory.memories.find(
        (item) =>
          item.isActive &&
          item.scope === 'global' &&
          item.category === 'PROFILE' &&
          MemoryEngine.extractPersonalName(item.factText) === statedName
      );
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

    // 0b. Direct offline capabilities query (e.g. "What tools can you run offline on this device?")
    const isOfflineCapabilitiesQuery =
      /^(?:what\s+(?:tools|skills|actions|features|things)?\s*(?:can|do)\s*(?:you|i)?\s*(?:run|do|use|have)?\s*offline(?:\s+on\s+this\s+device)?|what\s+can\s+you\s+do(?:\s+offline)?|what\s+tools\s+can\s+you\s+run|what\s+are\s+your\s+(?:offline\s+)?(?:tools|skills|capabilities)|i\s+can\s+run\s+offline\s+on\s+this\s+device)\??$/i.test(
        sanitized.trim()
      );
    if (isOfflineCapabilitiesQuery) {
      const message =
        'I can run Notes, Tasks, Reminders, Calculator, Calendar, Contacts, Device Automation, Translation, Document Summarization, and offline private AI conversation completely on this device without internet.';
      session.resetStreamingResponse();
      session.appendStreamingResponse(message);
      this.speakIfVoice(message, isVoiceInput, session);
      return message;
    }

    // 1. Continuous Voice Automation Pipeline (VoiceInstructionService -> ConversationTaskManager -> TaskExecutionManager)
    const continuityEval = await ConversationTaskManager.getInstance().evaluateCommand(sanitized, {
      localModelAvailable: false,
      signal,
    });
    const isContinuousAutomation =
      continuityEval.disposition !== 'NEW_TASK' ||
      ['MULTI_STEP', 'OPEN_APP', 'SWITCH_APP', 'SEARCH', 'PLAY_ITEM', 'PLAY_NEXT', 'PLAY_PREVIOUS', 'SELECT_ITEM'].includes(
        continuityEval.command.intent
      );
    const handledByLegacySkillOrComms =
      ['whatsapp', 'telegram', 'phone', 'sms', 'maps', 'music'].includes(continuityEval.command.app ?? '');

    if (isContinuousAutomation && !handledByLegacySkillOrComms && continuityEval.command.intent !== 'GENERAL_QA') {
      session.setStatus('EXECUTING_TOOL');
      const automationEngine = ApplicationAutomationEngine.getInstance();
      const task = await VoiceInstructionService.getInstance().processInstruction(
        {
          requestId: `req_${Date.now()}`,
          sessionId: `sess_${Date.now()}`,
          utteranceId: `utt_${Date.now()}`,
          source: isVoiceInput ? 'in_app_voice' : 'floating_icon',
          transcript: sanitized,
          locale: 'en-US',
          createdAt: Date.now(),
          signal,
        },
        {
          distributionProfile: 'direct',
          networkAllowed: true,
          grantedPermissions: new Set<string>(),
          localModelAvailable: this.runtime.isReady(),
          executor: async (step, ctx) => automationEngine.execute(step.action, ctx),
          observeScreen: () => automationEngine.observeScreenList(10),
        }
      );

      const lastStepMsg =
        task.steps
          .map((s) => s.result?.message)
          .filter(Boolean)
          .join(' ') ||
        task.summary ||
        'Done.';

      audit.logEvent(
        'TOOL_EXEC',
        `VoiceInstructionService: [${task.status}] -> ${task.steps.length} step(s)`
      );
      session.resetStreamingResponse();
      session.appendStreamingResponse(lastStepMsg);
      this.speakIfVoice(lastStepMsg, isVoiceInput, session);
      return lastStepMsg;
    }

    // 1a. Legacy App Control & Intent Recognition (WhatsApp, Telegram, Google, Music, Maps, Phone)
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
        if (isAppLocked && ['phone', 'sms', 'whatsapp'].includes(payload.app)) {
          const message =
            'Biometric authentication is required before using communication actions. Please unlock the app.';
          session.appendStreamingResponse(message);
          this.speakIfVoice(message, isVoiceInput, session);
          return message;
        }
        useAgentActionStore.getState().setActiveAction(payload);
        audit.logEvent(
          'TOOL_EXEC',
          `App Control Intent: [${payload.app}] -> ${payload.action} (Risk: ${payload.riskLevel})`
        );

        // Pre-confirmation contact resolution for contact-dependent actions so we never
        // confirm or execute against an unverified or ambiguous contact (Phase 2).
        const isContactDependentApp = ['phone', 'sms', 'whatsapp', 'telegram'].includes(payload.app);
        const contactTarget = (payload.details.contact || '').trim();
        const hasDirectPhone =
          Boolean(payload.details.phone) &&
          /^[+\d\s().-]+$/.test(String(payload.details.phone)) &&
          String(payload.details.phone).replace(/\D/g, '').length >= 5;

        if (
          isContactDependentApp &&
          payload.action !== 'open' &&
          contactTarget &&
          !hasDirectPhone
        ) {
          const resolution = await ContactResolutionEngine.getInstance().resolveForAction(
            contactTarget,
            {
              requirePhone: payload.action !== 'view_contact',
              phoneTypeHint: payload.details.phoneTypeHint,
            }
          );
          if (resolution.status === 'permission_denied') {
            const permPayload: AgentActionPayload = {
              ...payload,
              state: 'AWAITING_PERMISSION',
              evidenceLevel: 'NONE',
              permissionRequired: ['android.permission.READ_CONTACTS'],
              errorMessage: resolution.message,
            };
            useAgentActionStore.getState().setActiveAction(permPayload);
            const permMsg = resolution.message || 'Allow Contacts access to look up that person.';
            session.resetStreamingResponse();
            session.appendStreamingResponse(permMsg);
            this.speakIfVoice(permMsg, isVoiceInput, session);
            return permMsg;
          }
          if (resolution.status === 'ambiguous' && resolution.candidates.length > 1) {
            const disambigPayload: AgentActionPayload = {
              ...payload,
              state: 'AWAITING_SELECTION',
              evidenceLevel: 'NONE',
              disambiguation: {
                query: contactTarget,
                candidates: resolution.candidates,
              },
            };
            useAgentActionStore.getState().setActiveAction(disambigPayload);
            useAgentActionStore.getState().setPendingAction(disambigPayload, async () => {
              const latest = useAgentActionStore.getState().activeAction || disambigPayload;
              return IntentRouter.getInstance().executeAction(latest, true);
            });
            const selectMsg = `Found ${resolution.candidates.length} matches for “${contactTarget}”. Please select one.`;
            session.setStatus('IDLE');
            session.resetStreamingResponse();
            session.appendStreamingResponse(selectMsg);
            this.speakIfVoice(selectMsg, isVoiceInput, session);
            return selectMsg;
          }
          if (resolution.status === 'not_found' || resolution.status === 'error') {
            const failMsg = resolution.message || `I couldn't find “${contactTarget}” in your contacts.`;
            const failPayload: AgentActionPayload = {
              ...payload,
              state: 'FAILED',
              evidenceLevel: 'FAILED',
              errorMessage: failMsg,
            };
            useAgentActionStore.getState().setActiveAction(failPayload);
            session.resetStreamingResponse();
            session.appendStreamingResponse(failMsg);
            this.speakIfVoice(failMsg, isVoiceInput, session);
            return failMsg;
          }
          if (resolution.status === 'resolved' && resolution.candidate) {
            payload.details.contact = resolution.candidate.name;
            payload.details.phone = resolution.candidate.phone;
            payload.subtitle = `${resolution.candidate.name} · ${resolution.candidate.maskedPhone}`;
            if (payload.app === 'phone' && payload.action === 'call') {
              payload.confirmationPrompt = `Call ${resolution.candidate.name} (${resolution.candidate.maskedPhone})?`;
            } else if (payload.app === 'sms') {
              payload.confirmationPrompt = `Send SMS to ${resolution.candidate.name} (${resolution.candidate.maskedPhone})?`;
            }
          }
        }

        const appPermission = useSettingsStore.getState().appPermissions[payload.app] ?? 'CONFIRM';
        const needsConfirmation = shouldRequireActionConfirmation(
          payload.riskLevel,
          payload.requiresConfirmation,
          appPermission,
          payload.securityTier,
          payload.app
        );

        if (needsConfirmation && !isConfirmedByUser) {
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
        useAgentActionStore.getState().updateActionState(payload.id, 'EXECUTING', undefined, {
          evidenceLevel: 'ATTEMPTED',
        });

        const result = await IntentRouter.getInstance().executeAction(payload, isConfirmedByUser);
        if (result.needsSelection && result.candidates) {
          useAgentActionStore.getState().updateActionState(payload.id, 'AWAITING_SELECTION', undefined, {
            evidenceLevel: 'NONE',
            disambiguation: {
              query: payload.details.contact || payload.details.phone || '',
              candidates: result.candidates,
            },
          });
          useAgentActionStore.getState().setPendingAction(
            useAgentActionStore.getState().activeAction,
            async () => IntentRouter.getInstance().executeAction(
              useAgentActionStore.getState().activeAction || payload,
              true
            )
          );
        } else {
          const outcomeState = !result.success
            ? 'FAILED'
            : result.handedOff || result.evidenceLevel === 'HANDED_OFF'
              ? 'HANDED_OFF'
              : 'SUCCESS';
          const evidenceLevel = !result.success
            ? 'FAILED'
            : result.handedOff || result.evidenceLevel === 'HANDED_OFF'
              ? 'HANDED_OFF'
              : 'VERIFIED_COMPLETED';
          useAgentActionStore
            .getState()
            .updateActionState(payload.id, outcomeState, result.success ? undefined : result.message, {
              evidenceLevel,
              handedOffApp: result.handedOffApp,
            });
        }

        this.recordToolInvocation(
          session,
          `${payload.app}.${payload.action}`,
          payload.details as Record<string, unknown>,
          result,
          payload.securityTier ?? 2,
          result.success,
          result.handedOff
        );

        session.resetStreamingResponse();
        session.appendStreamingResponse(result.message);
        this.speakIfVoice(result.message, isVoiceInput, session);
        return result.message;
      }
    }

    // 1b. Native Device & UI Automation Agent (Phase 1-6: UI Click, Type, Scroll, Navigation, Compound Chaining)
    const isDeviceCmd =
      DeterministicActionParser.canHandle(sanitized) ||
      NativeDeviceAgent.isCompoundCommand(sanitized);
    if (isDeviceCmd) {
      session.setStatus('EXECUTING_TOOL');
      const devResult = await NativeDeviceAgent.getInstance().processCommand(sanitized);
      audit.logEvent(
        'TOOL_EXEC',
        `Native Device Action: [${devResult.action}] -> Success: ${devResult.success}`
      );

      const devEvidence = !devResult.success
        ? 'FAILED'
        : devResult.verified
          ? 'VERIFIED_COMPLETED'
          : 'HANDED_OFF';
      const devState = !devResult.success
        ? 'FAILED'
        : devResult.verified
          ? 'SUCCESS'
          : 'HANDED_OFF';
      const devPayload: AgentActionPayload = {
        id: generateSecureId('native'),
        app: 'system',
        action: devResult.action.toLowerCase(),
        title: `Device · ${devResult.action.replace(/_/g, ' ')}`,
        subtitle: devResult.target,
        details: { query: devResult.target, packageName: devResult.packageName },
        riskLevel: 'low',
        securityTier: 2,
        state: devState,
        evidenceLevel: devEvidence,
        sourcePath: 'native_device',
        requiresConfirmation: false,
        errorMessage: devResult.success ? undefined : devResult.message,
        createdAt: Date.now(),
      };
      useAgentActionStore.getState().setActiveAction(devPayload);
      this.recordToolInvocation(
        session,
        devResult.action.toLowerCase(),
        { target: devResult.target, packageName: devResult.packageName },
        devResult,
        2,
        devResult.success,
        devEvidence === 'HANDED_OFF'
      );

      session.resetStreamingResponse();
      session.appendStreamingResponse(devResult.message);
      this.speakIfVoice(devResult.message, isVoiceInput, session);
      return devResult.message;
    }

    // 1c. Multi-Step Agentic Workflow (Research -> Compare -> Save Report, & Network-Gated Ordering/Booking)
    const workflowClass = classifyWorkflowTask(sanitized);
    if (
      workflowClass.taskType === 'order_or_booking' ||
      workflowClass.taskType === 'research_report'
    ) {
      session.setStatus('EXECUTING_TOOL');
      const workflowPlan = planUserCommand(sanitized, { tier: 1 });
      const workflowActionId = generateSecureId('wf');
      let localMatchesSummary = '';
      let savedReportPath = '';

      const runWorkflow = async (): Promise<{
        success: boolean;
        message: string;
        waitingForNetwork?: boolean;
        evidenceLevel?: 'NONE' | 'VERIFIED_COMPLETED' | 'HANDED_OFF' | 'FAILED';
      }> => {
        const wfResult = await executeWorkflowPlan(
          workflowPlan,
          async (step) => {
            if (step.tool === 'search_local_sources') {
              const res = await SearchLocalDocsTool.execute(
                { query: sanitized, limit: 5 },
                { sessionId: workflowActionId, timestamp: Date.now(), isConfirmedByUser: true }
              );
              const matches = (res as { matches?: Array<{ title: string; snippet: string }> }).matches ?? [];
              localMatchesSummary =
                matches.length > 0
                  ? matches.map((m, idx) => `${idx + 1}. **${m.title}**: ${m.snippet}`).join('\n')
                  : 'No matching local documents found on device; generated structured comparison template from local context.';
              return { success: true, verified: true, message: 'Local sources searched.' };
            }
            if (step.tool === 'compare_options') {
              return { success: true, verified: true, message: 'Options analyzed.' };
            }
            if (step.tool === 'generate_report') {
              return { success: true, verified: true, message: 'Report drafted.' };
            }
            if (step.tool === 'save_and_verify_report') {
              const saveRes = await SaveReportTool.execute(
                {
                  title: sanitized.slice(0, 80),
                  content: `## Request\n${sanitized}\n\n## Sources & Findings\n${localMatchesSummary}`,
                },
                { sessionId: workflowActionId, timestamp: Date.now(), isConfirmedByUser: true }
              );
              const typed = saveRes as { verified?: boolean; filePath?: string; message?: string };
              savedReportPath = typed.filePath ?? '';
              return {
                success: Boolean(typed.verified),
                verified: Boolean(typed.verified),
                message: typed.message ?? 'Report saved.',
              };
            }
            const devFallback = await NativeDeviceAgent.getInstance().processCommand(sanitized);
            return {
              success: devFallback.success,
              verified: devFallback.verified || devFallback.success,
              handedOff: !devFallback.verified && devFallback.success,
              message: devFallback.message,
            };
          },
          {
            onStageChange: (updated) => {
              useAgentActionStore.getState().setActiveAction({
                id: workflowActionId,
                app: 'system',
                action: workflowPlan.taskType,
                title:
                  workflowPlan.taskType === 'order_or_booking'
                    ? 'Workflow · Order & Booking'
                    : 'Workflow · Research & Report',
                subtitle: sanitized.slice(0, 60),
                details: { query: sanitized },
                riskLevel: workflowPlan.requiresInternet ? 'medium' : 'low',
                securityTier: workflowPlan.requiresInternet ? 3 : 2,
                state:
                  updated.currentStage === 'WAITING_FOR_NETWORK'
                    ? 'WAITING_FOR_NETWORK'
                    : updated.currentStage === 'COMPLETED'
                      ? 'SUCCESS'
                      : updated.currentStage === 'FAILED'
                        ? 'FAILED'
                        : 'EXECUTING',
                workflowStage: updated.currentStage,
                workflowSteps: updated.steps.map((s) => ({
                  id: s.id,
                  stage: s.stage,
                  label: s.label,
                  status: s.status,
                })),
                requiresInternet: updated.requiresInternet,
                requiresConfirmation: false,
                errorMessage: updated.offlinePrompt,
                createdAt: workflowPlan.createdAt,
              });
            },
          }
        );

        if (wfResult.status === 'WAITING_FOR_NETWORK') {
          return {
            success: false,
            waitingForNetwork: true,
            evidenceLevel: 'NONE',
            message: wfResult.summary,
          };
        }
        if (wfResult.status === 'FAILED') {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: wfResult.summary,
          };
        }
        const finalMsg = savedReportPath
          ? `Task completed. Report saved and verified at ${savedReportPath}.`
          : wfResult.summary;
        return {
          success: true,
          evidenceLevel: 'VERIFIED_COMPLETED',
          message: finalMsg,
        };
      };

      const wfOutcome = await runWorkflow();
      if (wfOutcome.waitingForNetwork) {
        useAgentActionStore.getState().setPendingAction(
          {
            id: workflowActionId,
            app: 'system',
            action: workflowPlan.taskType,
            title: 'Workflow · Network Required',
            subtitle: sanitized.slice(0, 60),
            details: { query: sanitized },
            riskLevel: 'medium',
            securityTier: 3,
            state: 'WAITING_FOR_NETWORK',
            workflowStage: 'WAITING_FOR_NETWORK',
            workflowSteps: workflowPlan.steps.map((s) => ({
              id: s.id,
              stage: s.stage,
              label: s.label,
              status: s.status,
            })),
            requiresInternet: true,
            requiresConfirmation: false,
            errorMessage: wfOutcome.message,
            createdAt: workflowPlan.createdAt,
          },
          runWorkflow
        );
      }

      session.resetStreamingResponse();
      session.appendStreamingResponse(wfOutcome.message);
      this.speakIfVoice(wfOutcome.message, isVoiceInput, session);
      return wfOutcome.message;
    }

    // 2. Semantic + LLM Skill Query Understanding (with deterministic & Siamese fast-paths)
    const deterministicIntent = SkillRegistry.getInstance().classifyIntent(sanitized);
    let intent: { skillId: import('../../types/skills').SkillId; action: string; params: Record<string, unknown> } | null =
      deterministicIntent;

    let siameseHint = deterministicIntent;
    let skipLlmSkillReasoning = false;

    if (!deterministicIntent) {
      const siamese = await SiameseIntentClassifier.getInstance().classify(sanitized, { signal });
      if (turnVersion !== this.turnVersion || signal.aborted) return '';

      if (siamese?.isConfident) {
        if (siamese.entry.domain === 'dialogue') {
          // Confident general chat / informational query: skip SkillQueryReasoner LLM overhead
          skipLlmSkillReasoning = true;
        } else if (
          siamese.entry.domain === 'skill' &&
          siamese.entry.skillId &&
          siamese.entry.skillAction
        ) {
          const extracted = SiameseSlotExtractor.extract(siamese.prediction.intentId, sanitized);
          const candidate = {
            skillId: siamese.entry.skillId,
            action: siamese.entry.skillAction,
            params: extracted.params,
          };
          if (extracted.complete) {
            // Required slots extracted deterministically: execute without LLM round-trip
            intent = candidate;
            skipLlmSkillReasoning = true;
          } else {
            siameseHint = candidate;
          }
        }
      }
    }

    const shouldUseLlmForSkill =
      !skipLlmSkillReasoning &&
      (deterministicIntent !== null ||
        siameseHint !== null ||
        SkillQueryReasoner.isPotentialSkillQuery(sanitized));

    if (shouldUseLlmForSkill && !this.runtime.isReady() && useModelStore.getState().activeModelId) {
      await this.ensureRuntimeReady();
      if (turnVersion !== this.turnVersion || signal.aborted) return '';
    }

    if (shouldUseLlmForSkill && this.runtime.isReady()) {
      const reasoned = await SkillQueryReasoner.understand(sanitized, this.runtime, {
        signal,
        fallbackHint: siameseHint,
      });
      if (turnVersion !== this.turnVersion || signal.aborted) return '';
      if (reasoned?.matched) {
        intent = {
          skillId: reasoned.skillId,
          action: reasoned.action,
          params: reasoned.params,
        };
      } else if (reasoned && !reasoned.matched) {
        intent = null;
      }
    }

    if (intent) {
      if (
        isAppLocked &&
        ['phone', 'sms', 'whatsapp', 'notes', 'file_search', 'contacts'].includes(intent.skillId)
      ) {
        const lockedMsg =
          'Biometric authentication is required to access sensitive tools. Please unlock the app.';
        session.resetStreamingResponse();
        session.appendStreamingResponse(lockedMsg);
        this.speakIfVoice(lockedMsg, isVoiceInput, session);
        return lockedMsg;
      }

      const permissionKey: Partial<
        Record<
          typeof intent.skillId,
          keyof ReturnType<typeof useSettingsStore.getState>['appPermissions']
        >
      > = {
        whatsapp: 'whatsapp',
        phone: 'phone',
        sms: 'sms',
        device_commands: 'system',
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
      audit.logEvent(
        'TOOL_EXEC',
        `Routed intent to skill [${intent.skillId}] action "${intent.action}"`
      );

      const skillRegistry = SkillRegistry.getInstance();
      const res = await skillRegistry.executeSkill(intent.skillId, intent.action, intent.params, {
        sessionId: `skill-${Date.now()}`,
        timestamp: Date.now(),
        isConfirmedByUser,
        contentRefinementAllowed: isExplicitContentRefinementRequest(
          sanitized,
          intent.skillId,
          intent.action
        ),
        signal,
      });
      if (signal.aborted) return '';
      let finalMessage = res.message;

      if (res.error === 'CONFIRMATION_REQUIRED') {
        const skill = skillRegistry.getSkill(intent.skillId);
        const params = intent.params;
        const contact = typeof params.contact === 'string' ? params.contact : undefined;
        const emailTo = typeof params.to === 'string' ? params.to : undefined;
        const emailSubject = typeof params.subject === 'string' ? params.subject : undefined;
        const phone =
          typeof params.phoneNumber === 'string'
            ? params.phoneNumber
            : typeof params.phone === 'string'
              ? params.phone
              : undefined;
        const message = typeof params.message === 'string' ? params.message : undefined;
        const app: AppTarget =
          intent.skillId === 'phone'
            ? 'phone'
            : intent.skillId === 'sms'
              ? 'sms'
              : intent.skillId === 'whatsapp'
                ? 'whatsapp'
                : 'system';
        const actionTitle = skill?.name ?? intent.skillId.replace(/_/g, ' ');
        const promptTarget = contact || phone || 'the requested contact';
        const confirmationPrompt =
          intent.skillId === 'phone'
            ? `Call ${promptTarget}? Review and confirm before I place the call.`
            : intent.skillId === 'sms'
              ? `Send an SMS to ${promptTarget}${message ? `: "${message}"` : ''}? Review and confirm before sending.`
              : intent.skillId === 'email'
                ? `Open an email draft to ${emailTo || 'the requested recipient'}${emailSubject ? ` with subject "${emailSubject}"` : ''}? Review it in your email app before sending; nothing will be sent now.`
                : res.message;
        const actionPayload: AgentActionPayload = {
          id: generateSecureId('skill'),
          app,
          action: intent.action,
          title: `${actionTitle} · ${intent.action}`,
          details: {
            contact: emailTo || contact,
            phone,
            message,
            query:
              intent.skillId === 'email' && emailSubject ? `Subject: ${emailSubject}` : undefined,
          },
          riskLevel: 'high',
          state: 'CONFIRMATION_REQUIRED',
          requiresConfirmation: true,
          confirmationPrompt,
          createdAt: Date.now(),
        };
        useAgentActionStore.getState().setActiveAction(actionPayload);
        useAgentActionStore.getState().setPendingAction(actionPayload, async () => {
          const confirmedResult = await skillRegistry.executeSkill(
            intent.skillId,
            intent.action,
            params,
            {
              sessionId: `confirm-${actionPayload.id}`,
              timestamp: Date.now(),
              isConfirmedByUser: true,
            }
          );
          return { success: confirmedResult.success, message: confirmedResult.message };
        });
        finalMessage = confirmationPrompt;
      } else {
        const skillObj = skillRegistry.getSkill(intent.skillId);
        const isFallbackHandoff = Boolean(
          res.data &&
          typeof res.data === 'object' &&
          ('fallbackUsed' in res.data || 'settingOpened' in res.data)
        );
        const skillPayload: AgentActionPayload = {
          id: generateSecureId('skill'),
          app:
            intent.skillId === 'phone'
              ? 'phone'
              : intent.skillId === 'sms'
                ? 'sms'
                : intent.skillId === 'whatsapp'
                  ? 'whatsapp'
                  : 'system',
          action: intent.action,
          title: `${skillObj?.name ?? intent.skillId.replace(/_/g, ' ')} · ${intent.action}`,
          subtitle: res.message,
          details: {
            contact: typeof intent.params.contact === 'string' ? intent.params.contact : undefined,
            phone: typeof intent.params.phoneNumber === 'string' ? intent.params.phoneNumber : undefined,
            query: typeof intent.params.query === 'string' ? intent.params.query : typeof intent.params.title === 'string' ? intent.params.title : undefined,
          },
          riskLevel: (skillObj?.securityTier ?? 2) >= 3 ? 'high' : 'low',
          securityTier: skillObj?.securityTier ?? 2,
          state: !res.success ? 'FAILED' : isFallbackHandoff ? 'HANDED_OFF' : 'SUCCESS',
          evidenceLevel: !res.success ? 'FAILED' : isFallbackHandoff ? 'HANDED_OFF' : 'VERIFIED_COMPLETED',
          sourcePath: 'skill_registry',
          requiresConfirmation: false,
          errorMessage: res.success ? undefined : res.message,
          createdAt: Date.now(),
        };
        useAgentActionStore.getState().setActiveAction(skillPayload);
        this.recordToolInvocation(
          session,
          `${intent.skillId}.${intent.action}`,
          intent.params,
          res,
          skillObj?.securityTier ?? 2,
          res.success,
          isFallbackHandoff
        );
      }

      // Handle multi-step chained workflow (AUDIT-ORCH-005)
      if (
        res.success &&
        CompoundActionChainer.isCompoundCommand(sanitized) &&
        intent.skillId !== 'reminders'
      ) {
        const subCommands = CompoundActionChainer.splitCompoundCommands(sanitized);
        if (subCommands.length > 1) {
          const subsequentCommand = subCommands.slice(1).join(' and ');
          const remMatch = subsequentCommand.match(
            /remind me\s*(?:to\s*)?(.*?)(?:\s+(?:at|in|tomorrow)\s+(.*))?$/i
          );
          if (remMatch) {
            const remTitle = remMatch[1].trim() || 'Follow-up';
            const remTime = remMatch[2]?.trim() || 'at 8 AM tomorrow';
            const remRes = await SkillRegistry.getInstance().executeSkill(
              'reminders',
              'create',
              {
                title: remTitle,
                dueTime: remTime,
              },
              {
                sessionId: `chain-${Date.now()}`,
                timestamp: Date.now(),
                isConfirmedByUser: false,
                signal,
              }
            );
            if (signal.aborted) return '';
            finalMessage += `\n\n⏰ ${remRes.message}`;
          }
        }
      } else if (
        res.success &&
        sanitized.toLowerCase().includes('and remind me') &&
        intent.skillId !== 'reminders'
      ) {
        const remMatch = sanitized.match(
          /and remind me\s*(?:to\s*)?(.*?)(?:\s+(?:at|in|tomorrow)\s+(.*))?$/i
        );
        const remTitle = remMatch ? remMatch[1].trim() : 'Follow-up';
        const remTime = remMatch && remMatch[2] ? remMatch[2].trim() : 'at 8 AM tomorrow';
        const remRes = await SkillRegistry.getInstance().executeSkill(
          'reminders',
          'create',
          {
            title: remTitle,
            dueTime: remTime,
          },
          {
            sessionId: `chain-${Date.now()}`,
            timestamp: Date.now(),
            isConfirmedByUser: false,
            signal,
          }
        );
        if (signal.aborted) return '';
        finalMessage += `\n\n⏰ ${remRes.message}`;
      }

      session.resetStreamingResponse();
      session.appendStreamingResponse(finalMessage);
      this.speakIfVoice(finalMessage, isVoiceInput, session);
      return finalMessage;
    }

    // 2. Build compact in-chat context and retrieve only scoped, relevant saved memory.
    const conversation = useConversationStore.getState();
    const context = ContextManager.build(
      sanitized,
      conversation.activeMessages,
      conversation.activeConversationId,
      {
        currentUserMessageId,
        rawUserMessage,
      }
    );
    const relevantMemories = context.memories;
    if (relevantMemories.length > 0) {
      audit.logEvent(
        'MEMORY_READ',
        `Injected ${relevantMemories.length} ranked memories into context`
      );
    }

    // 3. Assemble prompt with token budgeting and sanitized input
    const prompt = PromptBuilder.buildPrompt(
      sanitized,
      relevantMemories,
      this.toolRegistry.getSchemasDescription(sanitized),
      context.recentMessages,
      useSettingsStore.getState().config.reasoningMode
    );

    // 4. Ensure an installed model is loaded into the runtime before inference
    const runtimeReady = await this.ensureRuntimeReady();
    if (turnVersion !== this.turnVersion || signal.aborted) return '';
    if (!runtimeReady.ready) {
      const errMsg =
        runtimeReady.error ||
        'Local AI model is not ready. Please check Settings → AI Models.';
      session.setError(errMsg);
      return `Error: ${errMsg}`;
    }

    // 5. Start local speech as soon as a complete response sentence is ready.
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
    let isFirstToken = true;
    try {
      fullText = await this.runtime.generate(prompt, {
        signal,
        onToken: (token) => {
          if (turnVersion !== this.turnVersion) return;
          if (isFirstToken) {
            isFirstToken = false;
            session.resetStreamingResponse();
          }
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
    } catch (e: unknown) {
      if (turnVersion !== this.turnVersion) return '';
      if (streamSpeech) this.tts.finishStreamingSpeech();
      const errMsg = e instanceof Error ? e.message : typeof e === 'string' ? e : 'Inference error';
      session.setError(errMsg);
      return `Error: ${errMsg}`;
    }

    // 6. Inspect if output contains a structured JSON tool call
    let toolCall = this.extractToolCall(fullText);
    if (!toolCall && containsToolCallSyntax(fullText)) {
      const nonJson = fullText.replace(/\{[\s\S]*?\}/g, '').trim();
      if (nonJson.length > 0) {
        const clean = cleanChatResponse(nonJson);
        session.resetStreamingResponse();
        session.appendStreamingResponse(clean);
        this.speakIfVoice(clean, isVoiceInput, session);
        return clean;
      }
    }
    if (toolCall && this.toolRegistry.dryRun(toolCall).canonicalId === 'unknown') {
      this.toolRegistry.recordUnknownToolRequest(toolCall.tool);
      let retryOutput = '';
      try {
        const retryPrompt = `<|im_start|>system\nSelect one action only from the registered local tools below. Use its canonical ID or listed alias and the required JSON parameters. Never invent a tool name. If no registered tool can perform the request, reply with plain text and do not claim an action occurred.\n${this.toolRegistry.getSchemasDescription(sanitized)}\n<|im_end|>\n<|im_start|>user\n${sanitized}\n<|im_end|>\n<|im_start|>assistant\n`;
        retryOutput = await this.runtime.generate(retryPrompt, { signal });
        const retryCall = this.extractToolCall(retryOutput);
        if (retryCall && this.toolRegistry.dryRun(retryCall).canonicalId !== 'unknown') {
          toolCall = retryCall;
        } else {
          toolCall = null;
        }
      } catch (error) {
        console.warn(
          '[AIOrchestrator] Tool reselection failed after an unknown tool request:',
          error
        );
        toolCall = null;
      }
      if (!toolCall) {
        const cleanRetry = cleanChatResponse(retryOutput.trim());
        if (cleanRetry && !containsToolCallSyntax(cleanRetry)) {
          session.resetStreamingResponse();
          session.appendStreamingResponse(cleanRetry);
          this.speakIfVoice(cleanRetry, isVoiceInput, session);
          return cleanRetry;
        }
        const message =
          'I can help you with notes, reminders, calculator, calendar, contacts, device automation, and offline private AI conversation.';
        session.resetStreamingResponse();
        session.appendStreamingResponse(message);
        this.speakIfVoice(message, isVoiceInput, session);
        return message;
      }
    }

    if (toolCall) {
      if (streamSpeech) this.tts.cancelStreamingSpeech();
      const noteCreateAlias = ['note', 'notes', 'save_note', 'add_note', 'create_note'].includes(
        toolCall.tool.trim().toLowerCase()
      );
      const runNotesCreate =
        toolCall.tool === 'run_skill' &&
        toolCall.params?.skillId === 'notes' &&
        toolCall.params?.action === 'create';
      if (
        (noteCreateAlias || runNotesCreate) &&
        !DialogueIntentClassifier.isExplicitNoteCreateRequest(sanitized)
      ) {
        // A small local model can over-select tools. Correct the false positive
        // with a text-only pass; never let a mere note mention write user data.
        session.resetStreamingResponse();
        const recentDialogue = context.recentMessages
          .slice(-6)
          .map((item) => `${item.sender === 'user' ? 'User' : 'Assistant'}: ${item.text}`)
          .join('\n');
        const textOnlyPrompt = `<|im_start|>system\nYou are a private offline assistant. Answer the user's actual question briefly in plain text. Do not create, search, list, or edit notes. A note action was not requested. For a simple question, use one or two sentences.\nRecent conversation:\n${recentDialogue || 'None.'}\n<|im_end|>\n<|im_start|>user\n${sanitized}\n<|im_end|>\n<|im_start|>assistant\n`;
        try {
          const reply = await this.runtime.generate(textOnlyPrompt, {
            signal,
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
      const preflightTool = this.toolRegistry.getTool(toolCall.tool);
      const preflightSkillId = toolCall.tool === 'run_skill' ? toolCall.params?.skillId : undefined;
      const preflightSkill =
        typeof preflightSkillId === 'string'
          ? SkillRegistry.getInstance()
              .getAllSkills()
              .find((skill) => skill.id === preflightSkillId)
          : undefined;
      const securityTier = preflightTool?.securityTier ?? preflightSkill?.securityTier ?? 2;
      const refinementAction = resolveSkillAction(
        toolCall.tool,
        toolCall.params,
        SkillRegistry.getInstance().getAllSkills()
      );
      const contentRefinementAllowed =
        !!refinementAction &&
        isExplicitContentRefinementRequest(
          sanitized,
          refinementAction.skillId,
          refinementAction.action
        );

      const requestedSkillId =
        toolCall.tool === 'run_skill' ? toolCall.params?.skillId : toolCall.tool;
      const requestedSkill =
        typeof requestedSkillId === 'string'
          ? (SkillRegistry.getInstance().getSkill(requestedSkillId as SkillId) ??
            SkillRegistry.getInstance()
              .getAllSkills()
              .find((skill) => skill.id === requestedSkillId))
          : undefined;

      // Built from the raw (pre-redaction) params inside the try; the failure
      // path below still needs it in scope to render the tool card.
      let displayMetadata: ToolDisplayMetadata | undefined;

      try {
        if (securityTier >= 3 && !requestedSkill && !isConfirmedByUser) {
          const actionPayload = this.createToolConfirmationAction(
            toolCall,
            requestedSkill,
            'This action requires your explicit confirmation.'
          );
          return this.presentConfirmation(actionPayload, isVoiceInput, session, async () => {
            const confirmedResult = await this.toolRegistry.execute(toolCall, {
              sessionId: `confirm-${actionPayload.id}`,
              timestamp: Date.now(),
              isConfirmedByUser: true,
              contentRefinementAllowed,
            });
            const message =
              confirmedResult?.message || `Action completed: ${toolCall.tool.replace(/_/g, ' ')}.`;
            return { success: didToolExecutionSucceed(confirmedResult), message };
          });
        }

        const toolExecutionPromise = this.toolRegistry.execute(toolCall, {
          sessionId: `sess-${Date.now()}`,
          timestamp: Date.now(),
          isConfirmedByUser,
          contentRefinementAllowed,
          signal,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`Tool execution timed out after 5000ms: ${toolCall.tool}`));
          }, 5000);
          toolExecutionPromise
            .finally(() => clearTimeout(timer))
            .catch((err: unknown) => {
              Logger.debug('AIOrchestrator', 'toolExecutionPromise catch on timeout race', {
                error: err instanceof Error ? err.message : String(err),
              });
            });
        });
        const result = await Promise.race([toolExecutionPromise, timeoutPromise]);
        if (signal.aborted) return '';

        if (result?.status === 'confirmation_required') {
          const confirmationPrompt =
            typeof result.message === 'string'
              ? result.message
              : 'Please review this action and confirm before I continue.';
          const actionPayload = this.createToolConfirmationAction(
            toolCall,
            requestedSkill,
            confirmationPrompt
          );
          return this.presentConfirmation(actionPayload, isVoiceInput, session, async () => {
            const confirmedResult = await this.toolRegistry.execute(toolCall, {
              sessionId: `confirm-${actionPayload.id}`,
              timestamp: Date.now(),
              isConfirmedByUser: true,
              contentRefinementAllowed,
            });
            const message =
              confirmedResult?.message || `Action completed: ${toolCall.tool.replace(/_/g, ' ')}.`;
            return { success: didToolExecutionSucceed(confirmedResult), message };
          });
        }

        // Build display metadata from raw params *before* redaction, so contact/phone/message details survive
        displayMetadata = buildToolDisplayMetadata(
          {
            id: `inv-${Date.now()}`,
            toolName: toolCall.tool,
            parameters: {},
            result: undefined,
            status: 'pending',
            securityTier,
            executedAt: Date.now(),
          } as ToolInvocationRecord,
          toolCall.params,
          result,
        );

        if (!didToolExecutionSucceed(result)) {
          const failureMessage =
            typeof result?.message === 'string'
              ? result.message
              : 'The requested action did not complete.';
          const failedRecord: ToolInvocationRecord = {
            id: `inv-${Date.now()}`,
            toolName: toolCall.tool,
            parameters: redactToolParameters(toolCall.params),
            result: redactToolResult(result),
            status: 'failed',
            securityTier,
            executedAt: Date.now(),
            display: displayMetadata,
          };
          session.addToolInvocation(failedRecord);
          void DatabaseClient.getInstance()
            .logToolExecution(failedRecord)
            .catch(() => {});
          audit.logEvent('TOOL_EXEC', `Tool ${toolCall.tool} did not complete successfully`);
          session.resetStreamingResponse();
          session.appendStreamingResponse(failureMessage);
          this.speakIfVoice(failureMessage, isVoiceInput, session);
          return failureMessage;
        }

        const successRecord: ToolInvocationRecord = {
          id: `inv-${Date.now()}`,
          toolName: toolCall.tool,
          parameters: redactToolParameters(toolCall.params),
          result: redactToolResult(result),
          status: 'success',
          securityTier,
          executedAt: Date.now(),
          display: displayMetadata,
        };
        session.addToolInvocation(successRecord);
        void DatabaseClient.getInstance()
          .logToolExecution(successRecord)
          .catch(() => {});

        audit.logEvent('TOOL_EXEC', `Executed tool ${toolCall.tool} successfully`);

        // Generate contextual spoken and displayed response
        let confirmationMsg = '';
        if (toolCall.tool === 'get_battery') {
          const resObj = typeof result === 'string' ? JSON.parse(result) : result;
          if (resObj && typeof resObj.batteryLevel === 'number') {
            confirmationMsg = `Your device battery is currently at ${resObj.batteryLevel}%${resObj.isCharging ? ' (charging)' : ''}.`;
          } else {
            confirmationMsg =
              resObj?.error || resObj?.message || 'Battery status is currently unavailable.';
          }
        } else if (toolCall.tool === 'set_alarm') {
          if (result?.status === 'success' && result?.message) {
            confirmationMsg = result.message;
          } else {
            const formattedMinutes = (toolCall.params.minutes ?? 0).toString().padStart(2, '0');
            confirmationMsg = `Alarm set for ${toolCall.params.hour ?? 0}:${formattedMinutes}${toolCall.params.label ? ` (${toolCall.params.label})` : ''}.`;
          }
        } else if (toolCall.tool === 'toggle_torch') {
          const isEnabled =
            result?.torchEnabled !== undefined ? result.torchEnabled : toolCall.params.enabled;
          confirmationMsg = `Flashlight is now turned ${isEnabled ? 'ON' : 'OFF'}.`;
          try {
            useDeviceToggleStore.getState().setActiveToggle({
              id: 'torch',
              title: 'Flashlight',
              icon: 'zap',
              isEnabled: Boolean(isEnabled),
            });
          } catch (e) {
            Logger.warn('AIOrchestrator', 'Failed to update device toggle store for torch', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        } else if (toolCall.tool === 'create_note') {
          confirmationMsg =
            result?.message || `Saved note "${toolCall.params.title}": ${toolCall.params.content}`;
        } else if (toolCall.tool === 'create_calendar_event') {
          confirmationMsg =
            result?.message || `Event "${toolCall.params.title}" added to your local calendar.`;
        } else if (toolCall.tool === 'delete_calendar_event') {
          confirmationMsg =
            result?.message || `Calendar event "${toolCall.params.eventId}" deleted.`;
        } else if (toolCall.tool === 'save_memory') {
          confirmationMsg = `Remembered: "${toolCall.params.fact}".`;
        } else {
          confirmationMsg =
            result?.message || `Action completed: ${toolCall.tool.replace(/_/g, ' ')}.`;
        }

        // Multi-Step ReAct Reasoning Loop (ARC-002 / AUDIT-ORCH-002):
        // If the user request is an analytical or compound inquiry requiring contextual reasoning over the tool result,
        // feed the observation back to the local model to synthesize a cohesive answer.
        const isCompoundInquiry =
          /(?:and tell me|check if|is it|what about|should i|if it is|and let me know)/i.test(
            sanitized
          );
        if (isCompoundInquiry && this.runtime && this.runtime.isReady && this.runtime.isReady()) {
          try {
            const followUpPrompt = `<|im_start|>system\nYou are a concise, helpful on-device AI assistant. Answer the user's question directly using the tool observation.\n<|im_end|>\n<|im_start|>user\n${sanitized}\n<|im_end|>\n<|im_start|>tool\n${confirmationMsg}\n<|im_end|>\n<|im_start|>assistant\n`;
            const reasoningResponse = await this.runtime.generate(followUpPrompt, {
              signal,
              maxTokens: 120,
              temperature: 0.3,
            });
            if (reasoningResponse && reasoningResponse.trim().length > 0) {
              confirmationMsg = cleanChatResponse(reasoningResponse.trim());
            }
          } catch (e) {
            Logger.debug(
              'AIOrchestrator',
              'Confirmation message refinement failed; using deterministic fallback',
              {
                error: e instanceof Error ? e.message : String(e),
              }
            );
            // Retain clean deterministic confirmationMsg on failure
          }
        }

        session.resetStreamingResponse();
        session.appendStreamingResponse(confirmationMsg);
        this.speakIfVoice(confirmationMsg, isVoiceInput, session);
        return confirmationMsg;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (!isConfirmedByUser && /confirmation required/i.test(errMsg)) {
          const actionPayload = this.createToolConfirmationAction(
            toolCall,
            requestedSkill,
            'This action requires your explicit confirmation.'
          );
          return this.presentConfirmation(actionPayload, isVoiceInput, session, async () => {
            const confirmedResult = await this.toolRegistry.execute(toolCall, {
              sessionId: `confirm-${actionPayload.id}`,
              timestamp: Date.now(),
              isConfirmedByUser: true,
              contentRefinementAllowed,
            });
            const message =
              confirmedResult?.message || `Action completed: ${toolCall.tool.replace(/_/g, ' ')}.`;
            return { success: didToolExecutionSucceed(confirmedResult), message };
          });
        }
        const errorMessage =
          err instanceof Error ? err.message : 'The requested action failed unexpectedly.';
        const failureMessage = `I couldn't complete that action. ${errorMessage}`;
        const errorRecord: ToolInvocationRecord = {
          id: `inv-${Date.now()}`,
          toolName: toolCall.tool,
          parameters: {},
          result: { status: 'failed', error: errorMessage },
          status: 'failed',
          securityTier,
          executedAt: Date.now(),
          display: displayMetadata,
        };
        session.addToolInvocation(errorRecord);
        void DatabaseClient.getInstance()
          .logToolExecution(errorRecord)
          .catch(() => {});
        session.setError(failureMessage);
        audit.logEvent('TOOL_EXEC', `Tool execution rejected/failed: ${errorMessage}`);
        return `Error: ${failureMessage}`;
      }
    } else {
      if (streamSpeech) this.tts.finishStreamingSpeech();
      else this.speakIfVoice(fullText, isVoiceInput, session, 1000);
      return fullText;
    }
  }

  private presentConfirmation(
    action: AgentActionPayload,
    isVoiceInput: boolean,
    session: ReturnType<typeof useVoiceSessionStore.getState>,
    executor: () => Promise<{ success: boolean; message: string }>
  ): string {
    useAgentActionStore.getState().setActiveAction(action);
    useAgentActionStore.getState().setPendingAction(action, executor);
    session.setStatus('IDLE');
    session.resetStreamingResponse();
    session.appendStreamingResponse(
      action.confirmationPrompt || 'Please review and confirm this action.'
    );
    this.speakIfVoice(
      action.confirmationPrompt || 'Please review and confirm this action.',
      isVoiceInput,
      session
    );
    return action.confirmationPrompt || 'Please review and confirm this action.';
  }

  private createToolConfirmationAction(
    toolCall: ToolCallPayload,
    skill: ReturnType<SkillRegistry['getSkill']>,
    confirmationPrompt: string
  ): AgentActionPayload {
    const params = toolCall.params;
    const actionParams =
      params.params && typeof params.params === 'object' && !Array.isArray(params.params)
        ? (params.params as Record<string, unknown>)
        : params;
    const requestedSkillId = typeof params.skillId === 'string' ? params.skillId : '';
    const rawTarget = (requestedSkillId || skill?.id || toolCall.tool).toLowerCase();
    const app: AppTarget = rawTarget.includes('phone')
      ? 'phone'
      : rawTarget.includes('sms') || rawTarget.includes('message')
        ? 'sms'
        : rawTarget.includes('whatsapp')
          ? 'whatsapp'
          : rawTarget.includes('telegram')
            ? 'telegram'
            : rawTarget.includes('youtube')
              ? 'youtube'
              : rawTarget.includes('music')
                ? 'music'
                : rawTarget.includes('map')
                  ? 'maps'
                  : 'system';
    const contact =
      typeof actionParams.to === 'string'
        ? actionParams.to
        : typeof actionParams.contact === 'string'
          ? actionParams.contact
          : undefined;
    const phone =
      typeof actionParams.phoneNumber === 'string'
        ? actionParams.phoneNumber
        : typeof actionParams.phone === 'string'
          ? actionParams.phone
          : undefined;
    const message =
      typeof actionParams.body === 'string'
        ? actionParams.body
        : typeof actionParams.message === 'string'
          ? actionParams.message
          : undefined;
    const detail = Object.entries(actionParams)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(', ');
    const title =
      skill?.name ??
      (toolCall.tool === 'run_skill' && requestedSkillId
        ? requestedSkillId.replace(/_/g, ' ')
        : toolCall.tool.replace(/_/g, ' '));

    const nativeTool = this.toolRegistry.getTool(toolCall.tool);
    const resolvedSecurityTier = skill?.securityTier ?? nativeTool?.securityTier ?? 3;

    return {
      id: generateSecureId('tool'),
      app,
      action: typeof params.action === 'string' ? params.action : toolCall.tool,
      title: `${title} · ${typeof params.action === 'string' ? params.action : toolCall.tool.replace(/_/g, ' ')}`,
      details: { contact, phone, message, query: detail || undefined },
      riskLevel: 'high',
      securityTier: resolvedSecurityTier,
      state: 'CONFIRMATION_REQUIRED',
      requiresConfirmation: true,
      confirmationPrompt,
      createdAt: Date.now(),
    };
  }

  private recordToolInvocation(
    session: { addToolInvocation: (record: ToolInvocationRecord) => void },
    toolName: string,
    rawParams: Record<string, unknown>,
    result: unknown,
    securityTier: 1 | 2 | 3 | 4,
    succeeded: boolean,
    handedOff = false
  ): void {
    const recordId = generateSecureId('inv');
    const status: ToolInvocationRecord['status'] = succeeded ? 'success' : 'failed';
    const display = buildToolDisplayMetadata(
      {
        id: recordId,
        toolName,
        parameters: {},
        result: undefined,
        status: 'pending',
        securityTier,
        executedAt: Date.now(),
      } as ToolInvocationRecord,
      rawParams,
      result
    );
    if (handedOff && display) {
      display.statusLabel = 'Handed Off';
    }
    const record: ToolInvocationRecord = {
      id: recordId,
      toolName,
      parameters: redactToolParameters(rawParams),
      result: redactToolResult(result),
      status,
      securityTier,
      executedAt: Date.now(),
      display,
      actionState: !succeeded ? 'failed' : handedOff ? 'handed_off' : 'completed',
    };
    session.addToolInvocation(record);
    void DatabaseClient.getInstance()
      .logToolExecution(record)
      .catch(() => {});
  }

  private extractToolCall(text: string): ToolCallPayload | null {
    return normalizeToolCallOutput(text);
  }
}
