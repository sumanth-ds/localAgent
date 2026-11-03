/**
 * @file ConversationPipeline.ts
 * @description Handles the LLM -> TTS -> Playback lifecycle.
 * Consumes strictly normalized SpeechResult events and does NOT interact
 * directly with native ASR adapters or permissions.
 */

import type { SpeechResult } from '../../../speech/contracts/SpeechResult';
import { VoiceAgentOrchestrator } from '../../../engine/agent/VoiceAgentOrchestrator';
import { LocalTTSEngine } from '../../../engine/voice/LocalTTSEngine';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';

export interface ConversationPipelineCallbacks {
  onThinking?: () => void;
  onResponseToken?: (token: string) => void;
  onResponseComplete?: (fullResponse: string) => void;
  onSpeakingStart?: () => void;
  onSpeakingEnd?: () => void;
  onError?: (error: string) => void;
}

export class ConversationPipeline {
  private orchestrator = VoiceAgentOrchestrator.getInstance();
  private tts = new LocalTTSEngine();
  private isProcessing = false;

  /**
   * Consumes a normalized final transcript from the speech recognition layer.
   * Dispatches to LLM/agent orchestrator, streams TTS, and executes callback on completion.
   *
   * @param speechResult The normalized speech result.
   * @param callbacks Lifecycle event listeners.
   */
  async processSpeechResult(
    speechResult: SpeechResult,
    callbacks?: ConversationPipelineCallbacks
  ): Promise<string> {
    if (!speechResult.text || !speechResult.text.trim()) {
      return '';
    }

    if (this.isProcessing) {
      console.warn('[ConversationPipeline] Already processing a turn. Skipping duplicate.');
      return '';
    }

    this.isProcessing = true;
    callbacks?.onThinking?.();
    useVoiceSessionStore.getState().setStatus('THINKING');

    try {
      const result = await this.orchestrator.processVoicePipeline(speechResult.text);
      const reply = result.synthesizedResponse || 'I have completed your request.';

      useVoiceSessionStore.getState().setStreamingResponse(reply);
      callbacks?.onResponseComplete?.(reply);

      // Transition to SPEAKING
      useVoiceSessionStore.getState().setStatus('SPEAKING');
      callbacks?.onSpeakingStart?.();

      await new Promise<void>((resolve) => {
        this.tts.beginStreamingSpeech(() => {
          callbacks?.onSpeakingEnd?.();
          resolve();
        });
        this.tts.enqueueStreamingSpeech(reply);
        this.tts.finishStreamingSpeech();
      });

      return reply;
    } catch (err: any) {
      const errMsg = err?.message || 'Error processing speech turn.';
      callbacks?.onError?.(errMsg);
      useVoiceSessionStore.getState().setError(errMsg);
      return '';
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Interrupts or stops any active TTS audio output.
   */
  async interrupt(): Promise<void> {
    await this.tts.stop();
    this.isProcessing = false;
  }
}
