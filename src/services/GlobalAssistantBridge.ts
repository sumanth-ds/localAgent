// src/services/GlobalAssistantBridge.ts
// Headless bridge connecting the native Global Assistant floating orb to
// Kyvanta's full AIOrchestrator pipeline (LLM Q&A, skills, memory, device actions)
// without opening or redirecting to any app screen and without showing transcripts.

import { NativeEventEmitter, NativeModules } from 'react-native';
import { AIOrchestrator } from '../engine/orchestrator/AIOrchestrator';
import { Logger } from '../engine/diagnostics/Logger';

interface AssistantCommandEvent {
  requestId: string;
  text: string;
}

interface DictationNativeBridge {
  notifyAssistantBridgeReady?: () => Promise<boolean>;
  submitAssistantResponse?: (requestId: string, responseText: string) => Promise<boolean>;
  startGlobalAssistantService?: () => Promise<boolean>;
}

let initialized = false;

export function initializeGlobalAssistantBridge(): () => void {
  const nativeMod = NativeModules.DictationNativeModule as DictationNativeBridge | undefined;
  if (!nativeMod || initialized) {
    return () => {};
  }

  initialized = true;
  const emitter = new NativeEventEmitter(NativeModules.DictationNativeModule);

  const sub = emitter.addListener('kyvanta:assistant:command', (raw: unknown) => {
    const payload = raw as AssistantCommandEvent | null;
    const requestId = payload?.requestId;
    const text = payload?.text?.trim();
    if (!requestId || !text) return;

    void (async () => {
      try {
        const reply = await AIOrchestrator.getInstance().processUtterance(
          text,
          false,
          false,
          undefined,
          {
            turnSource: 'voice',
            manageVoiceSessionState: false,
            rawUserMessage: text,
          }
        );
        const usableReply =
          reply && reply.trim() && !reply.trim().startsWith('Error:')
            ? reply.trim()
            : 'I could not complete that request right now. Please check that a local AI model is loaded in Settings.';
        await nativeMod.submitAssistantResponse?.(requestId, usableReply);
      } catch (err) {
        Logger.warn('GlobalAssistantBridge', 'Voice pipeline failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        await nativeMod.submitAssistantResponse?.(
          requestId,
          'Sorry, I could not process that request.'
        );
      }
    })();
  });

  void nativeMod.notifyAssistantBridgeReady?.().catch(() => {});
  void nativeMod.startGlobalAssistantService?.().catch(() => {});

  return () => {
    sub.remove();
    initialized = false;
  };
}
