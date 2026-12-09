import { useState, useEffect, useCallback } from 'react';
import { Keyboard } from 'react-native';
import { NativeSpeechEngine, type STTState } from '../../../engine/voice/NativeSpeechEngine';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { Logger } from '../../../engine/diagnostics/Logger';

const speechEngine = NativeSpeechEngine.getInstance();

export function useChatVoiceInput(
  isActiveTab: boolean,
  onPartialTranscript: (text: string) => void,
  onFinalTranscript: (text: string) => void
) {
  const [sttState, setSttState] = useState<STTState>('IDLE');

  useEffect(() => {
    const unregister = speechEngine.registerCallbacks({
      onStateChange: (newState) => {
        if (isActiveTab) {
          setSttState(newState);
        }
      },
      onPartialResult: (partial) => {
        if (isActiveTab) {
          onPartialTranscript(partial);
        }
      },
      onFinalResult: (finalText) => {
        if (isActiveTab) {
          setSttState('IDLE');
          if (finalText && finalText.trim()) {
            onFinalTranscript(finalText.trim());
          }
        }
      },
      onError: (errMsg) => {
        if (isActiveTab) {
          const lower = errMsg.toLowerCase();
          if (
            lower.includes('no speech') ||
            lower.includes('no match') ||
            lower.includes('no speech recognized')
          ) {
            setSttState('IDLE');
            return;
          }
          setSttState('ERROR');
        }
      },
    });

    return () => {
      unregister();
    };
  }, [isActiveTab, onPartialTranscript, onFinalTranscript]);

  useEffect(() => {
    setSttState('IDLE');
    return () => {
      if (speechEngine.getState() !== 'IDLE') {
        speechEngine.stopListening().catch((err: unknown) => {
          Logger.debug('useChatVoiceInput', 'stopListening on unmount threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
      speechEngine.stopSpeaking().catch((err: unknown) => {
        Logger.debug('useChatVoiceInput', 'stopSpeaking on unmount threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    };
  }, []);

  const toggleMic = useCallback(async () => {
    const currentState = speechEngine.getState();
    if (
      sttState === 'LISTENING' ||
      sttState === 'RECORDING' ||
      currentState === 'LISTENING' ||
      currentState === 'RECORDING'
    ) {
      await speechEngine.stopListening();
      setSttState('IDLE');
    } else {
      Keyboard.dismiss();
      const language = useSettingsStore.getState().config.speechRecognitionLanguage || undefined;
      const started = await speechEngine.startListening(language);
      if (!started) {
        setSttState('IDLE');
      }
    }
  }, [sttState]);

  return {
    sttState,
    toggleMic,
  };
}
