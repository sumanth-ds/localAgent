/**
 * @file ConversationController.ts
 * @description Coordinates the VoiceSessionController and ConversationPipeline,
 * establishing hands-free multi-turn dialogs while maintaining strict architectural boundaries.
 */

import { VoiceSessionController } from '../session/VoiceSessionController';
import { ConversationPipeline } from './ConversationPipeline';
import type { VoiceSessionStatus } from '../session/VoiceSessionState';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';

export class ConversationController {
  private sessionController: VoiceSessionController;
  private pipeline: ConversationPipeline;
  private isMultiTurnEnabled = false;

  constructor(
    sessionController = new VoiceSessionController(),
    pipeline = new ConversationPipeline()
  ) {
    this.sessionController = sessionController;
    this.pipeline = pipeline;
    this.bindHandlers();
  }

  setMultiTurn(enabled: boolean) {
    this.isMultiTurnEnabled = enabled;
  }

  private bindHandlers() {
    this.sessionController.onResult(async (text, isFinal) => {
      useVoiceSessionStore.getState().setPartialTranscript(text);

      if (isFinal && text.trim()) {
        await this.sessionController.stopListening();
        await this.pipeline.processSpeechResult(
          {
            sessionId: 'current',
            text,
            isFinal: true,
          },
          {
            onSpeakingEnd: () => {
              this.sessionController.onTtsComplete(this.isMultiTurnEnabled);
            },
          }
        );
      }
    });

    this.sessionController.onStatusChange((status: VoiceSessionStatus) => {
      // Map to store statuses if needed
      if (status === 'IDLE') {
        useVoiceSessionStore.getState().setStatus('IDLE');
      } else if (status === 'LISTENING') {
        useVoiceSessionStore.getState().setStatus('LISTENING');
      }
    });

    this.sessionController.onError((code, message) => {
      useVoiceSessionStore.getState().setError(`${code}: ${message}`);
    });
  }

  async activate(): Promise<void> {
    await this.sessionController.activate();
  }

  async stop(): Promise<void> {
    await this.pipeline.interrupt();
    await this.sessionController.stopListening();
  }

  async cancel(): Promise<void> {
    await this.pipeline.interrupt();
    await this.sessionController.cancel();
    useVoiceSessionStore.getState().resetSession();
  }

  async destroy(): Promise<void> {
    await this.cancel();
    await this.sessionController.destroy();
  }
}
