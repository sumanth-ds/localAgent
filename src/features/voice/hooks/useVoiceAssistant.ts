import { useEffect, useMemo, useCallback } from 'react';
import { AppState } from 'react-native';
import { VoiceSessionController } from '../../../engine/voice/VoiceSessionController';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';
import { useConversationStore } from '../../../state/useConversationStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useAgentActionStore } from '../../../state/useAgentActionStore';
import { AIOrchestrator } from '../../../engine/orchestrator/AIOrchestrator';
import { ConversationIntelligenceEngine } from '../../../engine/conversation/ConversationIntelligenceEngine';
import { Logger } from '../../../engine/diagnostics/Logger';
import { statePresentation } from '../../../types/voiceSessionState';

const orchestrator = AIOrchestrator.getInstance();

export interface UseVoiceAssistantOptions {
  active?: boolean;
  assistantInvocationKey?: number;
  assistantTranscript?: string;
  onAssistantInvocationHandled?: () => void;
}

export function useVoiceAssistant(options: UseVoiceAssistantOptions = {}) {
  const {
    active = true,
    assistantInvocationKey = 0,
    assistantTranscript = '',
    onAssistantInvocationHandled,
  } = options;

  const controller = useMemo(() => VoiceSessionController.getInstance(), []);
  const voiceState = useVoiceSessionStore((s) => s.voiceState);
  const status = useVoiceSessionStore((s) => s.status);
  const streamingResponse = useVoiceSessionStore((s) => (active ? s.streamingResponse : ''));
  const currentSpokenSentence = useVoiceSessionStore((s) =>
    active ? s.currentSpokenSentence : ''
  );
  const error = useVoiceSessionStore((s) => s.error);
  const preferences = useSpeechPreferencesStore((s) => s.preferences);

  const presentation = statePresentation[voiceState.status];

  // Connect AIOrchestrator to the authoritative VoiceSessionController.
  // The controller owns the voice state machine and TTS playback; the
  // orchestrator only produces text so the two never fight over session state.
  useEffect(() => {
    controller.setUtteranceProcessor(
      async (userUtterance: string, signal: AbortSignal, onSentence: (chunk: string) => void) => {
        // Barge-in / session teardown aborts this turn. Stop the LLM request and
        // any streaming audio the orchestrator may have started.
        const handleAbort = () => {
          void orchestrator.interruptForBargeIn().catch((err: unknown) => {
            Logger.debug('useVoiceAssistant', 'interruptForBargeIn threw on abort', {
              error: err instanceof Error ? err.message : String(err),
            });
          });
        };
        if (signal.aborted) return '';
        signal.addEventListener('abort', handleAbort, { once: true });

        try {
          usePrivacyAuditStore
            .getState()
            .logEvent(
              'VOICE_SESSION',
              `User speech transcribed locally: "${userUtterance}"`,
              'Local Speech-to-Text'
            );
          const userMessageId = useConversationStore
            .getState()
            .addMessage({ sender: 'user', text: userUtterance });

          const convId = useConversationStore.getState().activeConversationId || 'conv_default';
          const historySnapshot = ConversationIntelligenceEngine.buildTurnHistory(
            useConversationStore.getState().activeMessages,
            {
              excludeMessageId: userMessageId,
              currentUserText: userUtterance,
            }
          );

          // Turn registration is bookkeeping. Kick it off in parallel with
          // context resolution and never await it on the response path.
          const turnPromise = ConversationIntelligenceEngine.getInstance()
            .startTurn(convId, userUtterance, 'VOICE_MIC')
            .catch(() => null);

          // Natural Conversation Intelligence resolution (ordinals, "why?", "make it shorter", topic corrections)
          const resolution = await ConversationIntelligenceEngine.getInstance().resolveContext(
            convId,
            userUtterance,
            historySnapshot
          );
          if (signal.aborted) return '';

          if (resolution.requiresClarification && resolution.clarificationQuestion) {
            useConversationStore.getState().addMessage({
              sender: 'assistant',
              text: resolution.clarificationQuestion,
            });
            return resolution.clarificationQuestion;
          }

          const toolsCountBefore = useVoiceSessionStore.getState().recentToolInvocations.length;
          const promptToProcess = resolution.resolvedUtterance || userUtterance;
          // Forward tokens so the controller can speak the first complete
          // phrase while the rest of the answer is still generating.
          const reply = await orchestrator.processUtterance(
            promptToProcess,
            false,
            false,
            onSentence,
            {
              turnSource: 'voice',
              manageVoiceSessionState: false,
              currentUserMessageId: userMessageId,
              rawUserMessage: userUtterance,
            }
          );
          if (signal.aborted) return '';

          const allTools = useVoiceSessionStore.getState().recentToolInvocations;
          const newTools = allTools.slice(toolsCountBefore);
          const currentAction =
            useAgentActionStore.getState().pendingAction ||
            useAgentActionStore.getState().activeAction;

          const isUsableReply = Boolean(reply && reply.trim() && !reply.startsWith('Error:'));
          if (isUsableReply) {
            useConversationStore.getState().addMessage({
              sender: 'assistant',
              text: reply,
              toolInvocations: newTools.length > 0 ? newTools : undefined,
              actionPayload: currentAction || undefined,
              inferenceSource: 'on-device',
            });
            void turnPromise
              .then((turn) =>
                turn?.id
                  ? ConversationIntelligenceEngine.getInstance().completeTurn(
                      turn.id,
                      convId,
                      reply,
                      reply
                    )
                  : false
              )
              .catch((err: unknown) => {
                Logger.debug('useVoiceAssistant', 'turnPromise completeTurn reply threw', {
                  error: err instanceof Error ? err.message : String(err),
                });
              });
            return reply;
          }

          if (reply && reply.trim().startsWith('Error:')) {
            // Keep the conversation alive with a spoken fallback instead of
            // reading raw "Error: ..." diagnostics aloud.
            const fallback = "Sorry, I couldn't process that just now. Please try again.";
            useConversationStore.getState().addMessage({ sender: 'assistant', text: fallback });
            void turnPromise
              .then((turn) =>
                turn?.id
                  ? ConversationIntelligenceEngine.getInstance()
                      .completeTurn(turn.id, convId, fallback, fallback)
                      .catch((err: unknown) => {
                        Logger.debug('useVoiceAssistant', 'completeTurn fallback failed', {
                          error: err instanceof Error ? err.message : String(err),
                        });
                        return false;
                      })
                  : false
              )
              .catch((err: unknown) => {
                Logger.debug('useVoiceAssistant', 'turnPromise completion chain failed', {
                  error: err instanceof Error ? err.message : String(err),
                });
              });
            return fallback;
          }

          // Empty turn: let the controller quietly reopen the microphone
          // instead of hanging in "thinking".
          void turnPromise
            .then((turn) =>
              turn?.id
                ? ConversationIntelligenceEngine.getInstance()
                    .completeTurn(turn.id, convId, '', '')
                    .catch((err: unknown) => {
                      Logger.debug('useVoiceAssistant', 'completeTurn empty failed', {
                        error: err instanceof Error ? err.message : String(err),
                      });
                      return false;
                    })
                : false
            )
            .catch((err: unknown) => {
              Logger.debug('useVoiceAssistant', 'empty turn completion chain failed', {
                error: err instanceof Error ? err.message : String(err),
              });
            });
          return '';
        } catch (err) {
          if (signal.aborted) return '';
          console.warn('[useVoiceAssistant] Voice turn failed:', err);
          return '';
        } finally {
          signal.removeEventListener('abort', handleAbort);
        }
      }
    );
  }, [controller]);

  // Recover voice session when returning from background / external apps
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && active) {
        const current = controller.getState();
        const targetLanguage =
          preferences.language ||
          useSettingsStore.getState().config.speechRecognitionLanguage ||
          undefined;

        if (current.status === 'idle' || current.status === 'error') {
          // Nothing live to preserve; a tap/invocation will start a new turn.
          return;
        }

        // Reopen capture without resetting the turn. resumeListening also
        // interrupts stale thinking/speaking turns left over from before the
        // app was backgrounded.
        void controller.resumeListening(targetLanguage);
      }
    });
    return () => sub.remove();
  }, [active, controller, preferences.language]);

  // Stop session whenever navigating away from Voice Mode
  useEffect(() => {
    if (!active && voiceState.status !== 'idle') {
      void controller.endSession();
    }
  }, [active, controller, voiceState.status]);

  // Handle digital assistant system invocation
  useEffect(() => {
    if (!assistantInvocationKey) return;
    if (assistantTranscript.trim()) {
      // submitUtterance runs the same turn pipeline as the microphone and
      // works from idle (a cold assistant invocation), unlike
      // handleFinalTranscript which only accepts live listening states.
      void controller.submitUtterance(assistantTranscript.trim());
      onAssistantInvocationHandled?.();
      return;
    }
    const targetLanguage =
      preferences.language ||
      useSettingsStore.getState().config.speechRecognitionLanguage ||
      undefined;
    void controller.startSession(true, targetLanguage);
    onAssistantInvocationHandled?.();
  }, [
    assistantInvocationKey,
    assistantTranscript,
    onAssistantInvocationHandled,
    controller,
    preferences.language,
  ]);

  const toggleMic = useCallback(async () => {
    switch (voiceState.status) {
      case 'listening':
      case 'attention':
      case 'endpointing':
        // Explicit stop while the user is actively being heard.
        await controller.endSession();
        break;
      case 'follow_up':
      case 'interrupted':
        // A tap inside the continuation window should keep the conversation
        // alive (re-arm the mic), not silently hang up on the user.
        await controller.resumeListening();
        break;
      case 'speaking':
      case 'thinking':
        await controller.interruptAssistant('user_action');
        break;
      case 'error':
        await controller.retry();
        break;
      default: {
        const targetLanguage =
          preferences.language ||
          useSettingsStore.getState().config.speechRecognitionLanguage ||
          undefined;
        await controller.startSession(true, targetLanguage);
      }
    }
  }, [voiceState.status, controller, preferences.language]);

  const endSession = useCallback(async () => {
    await controller.endSession();
  }, [controller]);

  return {
    controller,
    voiceState,
    status,
    streamingResponse,
    currentSpokenSentence,
    error,
    presentation,
    preferences,
    toggleMic,
    endSession,
  };
}
