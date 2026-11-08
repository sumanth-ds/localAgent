import { useEffect, useMemo, useCallback } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { VoiceSessionController } from '../../../engine/voice/VoiceSessionController';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';
import { useConversationStore } from '../../../state/useConversationStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { AIOrchestrator } from '../../../engine/orchestrator/AIOrchestrator';
import { ConversationIntelligenceEngine } from '../../../engine/conversation/ConversationIntelligenceEngine';
import { statePresentation, type VoiceState } from '../../../types/voiceSessionState';

const orchestrator = new AIOrchestrator();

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
  const currentSpokenSentence = useVoiceSessionStore((s) => (active ? s.currentSpokenSentence : ''));
  const error = useVoiceSessionStore((s) => s.error);
  const preferences = useSpeechPreferencesStore((s) => s.preferences);

  const presentation = statePresentation[voiceState.status];

  // Connect AIOrchestrator to the authoritative VoiceSessionController
  useEffect(() => {
    controller.setUtteranceProcessor(async (userUtterance: string) => {
      usePrivacyAuditStore.getState().logEvent(
        'VOICE_SESSION',
        `User speech transcribed locally: "${userUtterance}"`,
        'Local Speech-to-Text'
      );
      useConversationStore.getState().addMessage({ sender: 'user', text: userUtterance });

      const convId = useConversationStore.getState().activeConversationId || 'conv_default';
      const historySnapshot = useConversationStore.getState().activeMessages.map((m) => ({
        userText: m.sender === 'user' ? m.text : '',
        assistantText: m.sender === 'assistant' ? m.text : '',
      }));

      // Natural Conversation Intelligence resolution (ordinals, "why?", "make it shorter", topic corrections)
      const resolution = await ConversationIntelligenceEngine.getInstance().resolveContext(
        convId,
        userUtterance,
        historySnapshot
      );

      if (resolution.requiresClarification && resolution.clarificationQuestion) {
        useConversationStore.getState().addMessage({
          sender: 'assistant',
          text: resolution.clarificationQuestion,
        });
        return resolution.clarificationQuestion;
      }

      const turn = await ConversationIntelligenceEngine.getInstance().startTurn(
        convId,
        userUtterance,
        'VOICE_MIC'
      );

      const promptToProcess = resolution.resolvedUtterance || userUtterance;
      const reply = await orchestrator.processUtterance(promptToProcess, false, false);
      if (reply && !reply.startsWith('Error:')) {
        useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
        if (turn?.id) {
          await ConversationIntelligenceEngine.getInstance().completeTurn(
            turn.id,
            convId,
            reply,
            reply
          );
        }
      }
      return reply;
    });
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

        if (current.status === 'listening') {
          void controller.startSession(true, targetLanguage);
        } else if (current.status === 'speaking' || current.status === 'thinking') {
          controller.dispatch({ type: 'MICROPHONE_READY' });
          void controller.startSession(true, targetLanguage);
        }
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
      const utterance = assistantTranscript.trim();
      useConversationStore.getState().addMessage({ sender: 'user', text: utterance });
      void controller.handleFinalTranscript(utterance);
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
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    if (voiceState.status === 'listening' || voiceState.status === 'follow_up') {
      await controller.endSession();
    } else if (voiceState.status === 'speaking' || voiceState.status === 'thinking') {
      await controller.interruptAssistant('user_action');
    } else if (voiceState.status === 'error') {
      await controller.retry();
    } else {
      const targetLanguage =
        preferences.language ||
        useSettingsStore.getState().config.speechRecognitionLanguage ||
        undefined;
      await controller.startSession(true, targetLanguage);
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
