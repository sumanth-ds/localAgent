/**
 * @file ConversationController.ts
 * @description Coordinates the VoiceSessionController and ConversationPipeline,
 * establishing hands-free multi-turn dialogs while maintaining strict architectural boundaries.
 *
 * FIX ISSUE-003: After TTS completes, the microphone is explicitly restarted so the
 * assistant returns to LISTENING without requiring the user to tap again.
 *
 * FIX ISSUE-008: Subscribes to native VoiceSessionManager events (onConversationStateChanged,
 * onBargeInTriggered, onSessionStarted/Stopped) so native and TS state stay in sync.
 */

import { VoiceSessionController } from '../../../engine/voice/VoiceSessionController';
import { ConversationPipeline } from './ConversationPipeline';
import type { VoiceSessionStatus } from '../session/VoiceSessionState';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';
import { Logger } from '../../../engine/diagnostics/Logger';

// Lazy import for native event bridge — avoids crash in test/node environments
function getNativeEventBridge(): { addListener: (event: string, cb: (data: unknown) => void) => { remove: () => void } } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../modules/expo-voice-service/src');
    return mod.eventEmitter ?? mod.default ?? null;
  } catch (e) {
    Logger.debug('ConversationController', 'Native event bridge not available', {
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

export interface VoiceSessionAdapter {
  onResult?: (cb: (text: string, isFinal: boolean) => void) => void;
  onStatusChange?: (cb: (status: VoiceSessionStatus) => void) => void;
  onError?: (cb: (code: string | number, message: string) => void) => void;
  onTtsComplete?: (hasNextTurn: boolean) => void;
  activate?: () => Promise<void> | void;
  stopListening?: () => Promise<void> | void;
  cancel?: () => Promise<void> | void;
  destroy?: () => Promise<void> | void;
}

export class ConversationController {
  private sessionController: VoiceSessionAdapter;
  private pipeline: ConversationPipeline;
  private isMultiTurnEnabled = true;
  private nativeSubs: Array<{ remove: () => void }> = [];

  constructor(
    sessionController: VoiceSessionAdapter = VoiceSessionController.getInstance() as unknown as VoiceSessionAdapter,
    pipeline = new ConversationPipeline({ audioCoordinator: null })
  ) {
    this.sessionController = sessionController;
    this.pipeline = pipeline;
    this.bindHandlers();
    this.bindNativeEvents();
  }

  setMultiTurn(enabled: boolean) {
    this.isMultiTurnEnabled = enabled;
  }

  private bindHandlers() {
    if (typeof this.sessionController?.onResult === 'function') {
      this.sessionController.onResult(async (text: string, isFinal: boolean) => {
        // Barge-in detection while assistant is speaking or thinking:
        const currentStoreStatus = useVoiceSessionStore.getState().status;
        if ((currentStoreStatus === 'SPEAKING' || currentStoreStatus === 'THINKING') && text.trim()) {
          await this.pipeline.interrupt();
          useVoiceSessionStore.getState().setStatus('LISTENING');
          return;
        }

        useVoiceSessionStore.getState().setPartialTranscript(text);

        if (isFinal && text.trim()) {
          await this.sessionController.stopListening?.();
          await this.pipeline.processSpeechResult(
            {
              sessionId: 'current',
              text,
              isFinal: true,
            },
            {
              onSpeakingEnd: async () => {
                // Guaranteed exit from SPEAKING state
                if (this.isMultiTurnEnabled) {
                  useVoiceSessionStore.getState().setStatus('LISTENING');
                  this.sessionController.onTtsComplete?.(true);
                  // Re-start the listening session so audio capture resumes
                  try {
                    await this.sessionController.activate?.();
                  } catch (e) {
                    Logger.debug('ConversationController', 'Failed to re-arm listening session after TTS', {
                      error: e instanceof Error ? e.message : String(e),
                    });
                  }
                } else {
                  useVoiceSessionStore.getState().setStatus('IDLE');
                  this.sessionController.onTtsComplete?.(false);
                }
              },
            }
          );
        }
      });
    }

    if (typeof this.sessionController?.onStatusChange === 'function') {
      this.sessionController.onStatusChange((status: VoiceSessionStatus) => {
        if (status === 'IDLE') {
          useVoiceSessionStore.getState().setStatus('IDLE');
        } else if (status === 'LISTENING') {
          useVoiceSessionStore.getState().setStatus('LISTENING');
        }
      });
    }

    if (typeof this.sessionController?.onError === 'function') {
      this.sessionController.onError((code: string | number, message: string) => {
        useVoiceSessionStore.getState().setError(`${code}: ${message}`);
      });
    }
  }

  /**
   * FIX ISSUE-008: Subscribe to native VoiceSessionManager events so the TS layer
   * stays in sync with the authoritative native conversation state.
   */
  private bindNativeEvents() {
    const emitter = getNativeEventBridge();
    if (!emitter || typeof emitter.addListener !== 'function') return;

    // Native barge-in: interrupt pipeline and cancel TTS
    this.nativeSubs.push(
      emitter.addListener('onBargeInTriggered', async () => {
        await this.pipeline.interrupt();
        useVoiceSessionStore.getState().setStatus('LISTENING');
      })
    );

    // Native session stopped unexpectedly (e.g. service killed)
    this.nativeSubs.push(
      emitter.addListener('onSessionStopped', () => {
        useVoiceSessionStore.getState().resetSession();
      })
    );
  }

  async activate(): Promise<void> {
    await this.sessionController?.activate?.();
  }

  async stop(): Promise<void> {
    await this.pipeline.interrupt();
    await this.sessionController?.stopListening?.();
  }

  async cancel(): Promise<void> {
    await this.pipeline.interrupt();
    await this.sessionController?.cancel?.();
    useVoiceSessionStore.getState().resetSession();
  }

  async destroy(): Promise<void> {
    this.nativeSubs.forEach((sub) => {
      try {
        sub.remove();
      } catch (e) {
        Logger.debug('ConversationController', 'Failed to remove native subscription', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    });
    this.nativeSubs = [];
    await this.cancel();
    await this.sessionController?.destroy?.();
  }
}
