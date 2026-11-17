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
  // FIX ISSUE-002: Use the singleton instance, not `new LocalTTSEngine()`.
  // Multiple instances cause overlapping audio when both ConversationPipeline
  // and VoiceSessionController independently own TTS.
  private tts = LocalTTSEngine.getInstance();
  // FIX ISSUE-006: Replace bare boolean with generation counter + AbortController
  // so interruptions can cancel an in-flight turn instead of silently dropping it.
  private activeGeneration = 0;
  private activeAbortController: AbortController | null = null;

  /**
   * Consumes a normalized final transcript from the speech recognition layer.
   * Dispatches to LLM/agent orchestrator, streams TTS, and executes callback on completion.
   *
   * FIX ISSUE-006: Uses generation counter + AbortController so an interruption
   * during processing cancels the in-flight turn rather than silently dropping it.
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

    // Cancel any existing in-flight turn before starting a new one (barge-in path)
    this.activeAbortController?.abort();
    const generation = ++this.activeGeneration;
    const abortController = new AbortController();
    this.activeAbortController = abortController;

    callbacks?.onThinking?.();
    useVoiceSessionStore.getState().setStatus('THINKING');

    try {
      // FIX ISSUE-005: processVoicePipeline() previously spoke via TTS internally AND
      // returned synthesizedResponse for this pipeline to speak again — double TTS.
      // VoiceAgentOrchestrator no longer calls tts.speak() (fix applied there).
      // This pipeline is the sole owner of TTS output.
      const result = await this.orchestrator.processVoicePipeline(speechResult.text);

      // Guard: abort or superseded generation — discard result
      if (abortController.signal.aborted || generation !== this.activeGeneration) {
        return '';
      }

      const reply = result.synthesizedResponse || 'I have completed your request.';

      useVoiceSessionStore.getState().setStreamingResponse(reply);
      callbacks?.onResponseComplete?.(reply);

      // Transition to SPEAKING
      useVoiceSessionStore.getState().setStatus('SPEAKING');
      callbacks?.onSpeakingStart?.();

      await new Promise<void>((resolve) => {
        this.tts.beginStreamingSpeech(() => {
          if (!abortController.signal.aborted && generation === this.activeGeneration) {
            callbacks?.onSpeakingEnd?.();
          }
          resolve();
        });
        this.tts.enqueueStreamingSpeech(reply);
        this.tts.finishStreamingSpeech();
      });

      // Guaranteed fallback: never remain stuck in SPEAKING if callback did not transition
      if (!abortController.signal.aborted && generation === this.activeGeneration) {
        if (useVoiceSessionStore.getState().status === 'SPEAKING') {
          useVoiceSessionStore.getState().setStatus('IDLE');
        }
      }

      return reply;
    } catch (err: unknown) {
      if (abortController.signal.aborted) return '';
      const errMsg = err instanceof Error ? err.message : String(err || 'Error processing speech turn.');
      callbacks?.onError?.(errMsg);
      useVoiceSessionStore.getState().setError(errMsg);
      return '';
    } finally {
      if (this.activeAbortController === abortController) {
        this.activeAbortController = null;
      }
    }
  }

  /**
   * Interrupts or stops any active TTS audio output and cancels in-flight processing.
   * Safe to call during barge-in or manual stop.
   */
  async interrupt(): Promise<void> {
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.tts.cancelStreamingSpeech();
    await this.tts.stop();
    if (useVoiceSessionStore.getState().status === 'SPEAKING' || useVoiceSessionStore.getState().status === 'THINKING') {
      useVoiceSessionStore.getState().setStatus('LISTENING');
    }
  }
}
