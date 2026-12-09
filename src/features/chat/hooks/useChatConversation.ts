import { useState, useCallback, useRef } from 'react';
import { useConversationStore } from '../../../state/useConversationStore';
import { useModelStore } from '../../../state/useModelStore';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useAgentActionStore } from '../../../state/useAgentActionStore';
import { AvailableModels, type ModelInfo } from '../../../constants/ModelCatalog';
import { ModelDownloader } from '../../../engine/ai/ModelDownloader';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';
import { AIOrchestrator } from '../../../engine/orchestrator/AIOrchestrator';
import { ConversationIntelligenceEngine } from '../../../engine/conversation/ConversationIntelligenceEngine';
import { StreamingTokenBuffer } from '../../../engine/conversation/StreamingTokenBuffer';
import type { SelectedDocumentState } from './useChatAttachments';
import type { AgentActionPayload } from '../../../types/agentControl';
import type { HardwareAccelerationType } from '../../../engine/ai/HardwareAccelerationDetector';

const orchestrator = AIOrchestrator.getInstance();

function formatInferenceBackend(backend: HardwareAccelerationType, backendName: string): string {
  const deviceName = backendName.match(/\(([^)]+)\)/)?.[1];
  return deviceName ? `${backend} · ${deviceName}` : backend;
}

function formatModelInfo(modelName: string, backend?: string): string {
  if (!backend) return modelName;
  return `${modelName} · ${backend}`;
}

export function useChatConversation(onScrollToBottom: (animated?: boolean) => void) {
  const [isGenerating, setIsGenerating] = useState(false);
  const activeAssistantIdRef = useRef<string | null>(null);
  const cancelledTurnRef = useRef(false);

  const addMessage = useConversationStore((s) => s.addMessage);
  const updateStreamingMessage = useConversationStore((s) => s.updateStreamingMessage);
  const finalizeStreamingMessage = useConversationStore((s) => s.finalizeStreamingMessage);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  const sendMessage = useCallback(
    async (
      rawPrompt: string,
      selectedDocument: SelectedDocumentState | null,
      options?: { fromVoice?: boolean; textOverride?: boolean }
    ) => {
      const typedPrompt = rawPrompt.trim();
      const attachment = selectedDocument?.attachment;
      const attachmentContext = selectedDocument
        ? selectedDocument.content
          ? `\n\nExtracted text from ${attachment?.originalName}:\n${selectedDocument.content}`
          : `\n\nThe file "${attachment?.originalName}" is attached. ${selectedDocument.processingError || 'Its contents could not be extracted on this device; do not claim to have analyzed the file.'}`
        : '';
      const prompt = selectedDocument
        ? `${typedPrompt || 'Analyze the attached file'}${attachmentContext}`
        : typedPrompt;

      if (!prompt || isGenerating) return false;

      // Preflight check: ensure active model is ready or fallback to installed model
      const modelStore = useModelStore.getState();
      let targetModelId = modelStore.activeModelId;
      const downloader = new ModelDownloader();
      let isReady = await downloader.isModelInstalled(targetModelId);

      if (!isReady) {
        for (const candidate of AvailableModels) {
          if (await downloader.isModelInstalled(candidate.id)) {
            console.log(
              '[useChatConversation] Auto-switching to installed model candidate: ' + candidate.id
            );
            modelStore.setActiveModel(candidate.id);
            targetModelId = candidate.id;
            isReady = true;
            break;
          }
        }
      }

      if (!isReady) {
        finalizeStreamingMessage(
          'No AI model is installed on your device yet. Please open Settings → AI models to download a model to chat offline.',
          undefined,
          undefined,
          true,
          prompt
        );
        return false;
      }

      // 1. Add user message
      const userMessageId = addMessage({
        sender: 'user',
        text: typedPrompt || (attachment ? `Attached ${attachment.originalName}` : prompt),
        attachments: attachment ? [{ ...attachment, status: 'attached' }] : undefined,
      });

      setIsGenerating(true);
      onScrollToBottom(false);

      // 2. Add assistant placeholder for streaming
      const assistantMessageId = addMessage({
        sender: 'assistant',
        text: '',
        isStreaming: true,
        replyToMessageId: userMessageId,
        retryPrompt: typedPrompt || prompt,
      });
      activeAssistantIdRef.current = assistantMessageId;
      cancelledTurnRef.current = false;
      const tokenBuffer = StreamingTokenBuffer.getInstance();
      tokenBuffer.start(assistantMessageId);
      onScrollToBottom(false);

      const toolsCountBefore = useVoiceSessionStore.getState().recentToolInvocations.length;
      const inferenceCountBefore = useInferenceTelemetryStore.getState().totalInferenceCount;
      const existingAction = useAgentActionStore.getState().activeAction;
      if (
        existingAction &&
        existingAction.state !== 'CONFIRMATION_REQUIRED' &&
        existingAction.state !== 'AWAITING_SELECTION' &&
        existingAction.state !== 'AWAITING_PERMISSION' &&
        existingAction.state !== 'EXECUTING'
      ) {
        useAgentActionStore.getState().setActiveAction(null);
      }

      let promptToProcess = prompt;
      let activeTurnId: string | null = null;
      const convId = useConversationStore.getState().activeConversationId || 'conv_default';

      try {
        const historySnapshot = ConversationIntelligenceEngine.buildTurnHistory(
          useConversationStore.getState().activeMessages,
          {
            excludeMessageId: userMessageId,
            currentUserText: typedPrompt,
          }
        );
        const resolution = await ConversationIntelligenceEngine.getInstance().resolveContext(
          convId,
          prompt,
          historySnapshot
        );
        if (resolution.requiresClarification && resolution.clarificationQuestion) {
          finalizeStreamingMessage(resolution.clarificationQuestion);
          setIsGenerating(false);
          return true;
        }
        if (resolution.intent !== 'DIRECT_QUERY' && resolution.resolvedUtterance) {
          promptToProcess = resolution.resolvedUtterance;
        }
        const turnRecord = await ConversationIntelligenceEngine.getInstance().startTurn(
          convId,
          prompt,
          options?.fromVoice ? 'VOICE_MIC' : 'TEXT_CHAT'
        );
        if (turnRecord) {
          activeTurnId = turnRecord.id;
        }
      } catch (err) {
        console.warn('[useChatConversation] Context resolution notice:', err);
      }

      try {
        const reply = await orchestrator.processUtterance(
          promptToProcess,
          false,
          options?.fromVoice ?? false,
          (token) => tokenBuffer.pushToken(assistantMessageId, token),
          {
            turnSource: options?.fromVoice ? 'voice' : 'chat',
            currentUserMessageId: userMessageId,
            rawUserMessage: typedPrompt,
          }
        );

        const bufferedPartial = tokenBuffer.complete(assistantMessageId);
        if (cancelledTurnRef.current) {
          return true;
        }
        if (bufferedPartial) {
          updateStreamingMessage(bufferedPartial);
        }

        if (activeTurnId) {
          void ConversationIntelligenceEngine.getInstance().completeTurn(
            activeTurnId,
            convId,
            reply
          );
        }

        setTimeout(() => onScrollToBottom(true), 40);

        const telemetry = useInferenceTelemetryStore.getState();
        const activeModel = useModelStore.getState().activeModelId;
        const modelInfo = AvailableModels.find((m: ModelInfo) => m.id === activeModel);
        const modelName = modelInfo?.name || activeModel || 'AI Assistant';
        const inferenceBackend =
          telemetry.totalInferenceCount > inferenceCountBefore
            ? formatInferenceBackend(telemetry.activeBackend, telemetry.backendName)
            : undefined;
        const modelLabel = formatModelInfo(modelName, inferenceBackend);
        const allTools = useVoiceSessionStore.getState().recentToolInvocations;
        const newTools = allTools.slice(toolsCountBefore);
        const currentAction =
          useAgentActionStore.getState().pendingAction ||
          useAgentActionStore.getState().activeAction;

        if (reply.startsWith('Error:')) {
          const errorMessage = reply.slice('Error:'.length).trim();
          finalizeStreamingMessage(
            errorMessage
              ? `I couldn't generate a reply: ${errorMessage}`
              : "I couldn't generate a reply. Check Model status in Settings and try again.",
            undefined,
            undefined,
            true,
            prompt,
            inferenceBackend,
            undefined,
            'unknown'
          );
          return true;
        }

        finalizeStreamingMessage(
          reply || 'Action completed offline.',
          newTools.length > 0 ? newTools : undefined,
          currentAction || undefined,
          false,
          undefined,
          inferenceBackend,
          modelLabel,
          'on-device'
        );
        return true;
      } catch (err: unknown) {
        const partialOnError = tokenBuffer.cancel(assistantMessageId);
        if (partialOnError) {
          updateStreamingMessage(partialOnError);
        }
        console.warn('[useChatConversation] Message generation failed:', err);
        const errorMessage = err instanceof Error ? err.message : 'Unknown inference error.';
        finalizeStreamingMessage(
          `I couldn't generate a reply: ${errorMessage}`,
          undefined,
          undefined,
          true,
          prompt,
          useInferenceTelemetryStore.getState().totalInferenceCount > inferenceCountBefore
            ? formatInferenceBackend(
                useInferenceTelemetryStore.getState().activeBackend,
                useInferenceTelemetryStore.getState().backendName
              )
            : undefined,
          undefined,
          'unknown'
        );
        return true;
      } finally {
        activeAssistantIdRef.current = null;
        setIsGenerating(false);
        onScrollToBottom(true);
      }
    },
    [isGenerating, addMessage, updateStreamingMessage, finalizeStreamingMessage, onScrollToBottom]
  );

  const stopGeneration = useCallback(async () => {
    if (!isGenerating) return;
    cancelledTurnRef.current = true;
    const activeId = activeAssistantIdRef.current;
    try {
      await RuntimeFactory.getRuntime().cancel();
    } catch {
      // Ignore runtime cancel errors
    }
    const partial = activeId ? StreamingTokenBuffer.getInstance().cancel(activeId) : '';
    finalizeStreamingMessage(partial || 'Generation stopped.', undefined, undefined, false);
    activeAssistantIdRef.current = null;
    setIsGenerating(false);
  }, [finalizeStreamingMessage, isGenerating]);

  const confirmMessageAction = useCallback(
    async (messageId: string, action: AgentActionPayload) => {
      const succeeded = await executePendingAction(action.id);
      const result = useAgentActionStore.getState().activeAction;
      const nextState = result?.id === action.id ? result.state : succeeded ? 'SUCCESS' : 'FAILED';
      useConversationStore
        .getState()
        .updateMessageActionState(
          messageId,
          nextState,
          succeeded || nextState === 'AWAITING_SELECTION'
            ? undefined
            : result?.errorMessage || 'Action execution failed.'
        );
    },
    [executePendingAction]
  );

  const cancelMessageAction = useCallback(
    (messageId: string, action: AgentActionPayload) => {
      cancelPendingAction(action.id);
      useConversationStore
        .getState()
        .updateMessageActionState(messageId, 'CANCELLED', 'Action cancelled by user');
    },
    [cancelPendingAction]
  );

  const selectMessageCandidate = useCallback(
    async (
      messageId: string,
      action: AgentActionPayload,
      candidate: import('../../../types/agentControl').ContactCandidate
    ) => {
      useAgentActionStore.getState().selectDisambiguationCandidate(action.id, candidate);
      const updated = useAgentActionStore.getState().pendingAction;
      if (updated && !updated.requiresConfirmation) {
        const succeeded = await executePendingAction(updated.id);
        const result = useAgentActionStore.getState().activeAction;
        const nextState = result?.id === updated.id ? result.state : succeeded ? 'SUCCESS' : 'FAILED';
        useConversationStore
          .getState()
          .updateMessageActionState(
            messageId,
            nextState,
            succeeded ? undefined : result?.errorMessage || 'Action execution failed.'
          );
      } else if (updated) {
        useConversationStore
          .getState()
          .updateMessageActionState(messageId, updated.state);
      }
    },
    [executePendingAction]
  );

  return {
    isGenerating,
    sendMessage,
    stopGeneration,
    confirmMessageAction,
    cancelMessageAction,
    selectMessageCandidate,
  };
}
