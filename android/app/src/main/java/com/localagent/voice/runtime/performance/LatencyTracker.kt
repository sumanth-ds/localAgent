package com.localagent.voice.runtime.performance

import android.util.Log

/**
 * High-precision latency tracker for local voice interaction stages.
 */
class LatencyTracker {
    companion object {
        private const val TAG = "LatencyTracker"
    }

    data class StageBreakdown(
        val sttFinalizationMs: Long,
        val contextResolutionMs: Long,
        val llmTimeToFirstTokenMs: Long,
        val ttsFirstAudioMs: Long,
        val totalEndToEndMs: Long,
        val interruptionLatencyMs: Long?
    )

    private var speechEndpointTimeNanos: Long = 0
    private var sttFinalizedTimeNanos: Long = 0
    private var contextResolvedTimeNanos: Long = 0
    private var llmFirstTokenTimeNanos: Long = 0
    private var ttsFirstAudioTimeNanos: Long = 0
    private var interruptionTriggerNanos: Long = 0
    private var interruptionCompleteNanos: Long = 0

    fun onSpeechEndpoint() {
        speechEndpointTimeNanos = System.nanoTime()
    }

    fun onSttFinalized() {
        sttFinalizedTimeNanos = System.nanoTime()
    }

    fun onContextResolved() {
        contextResolvedTimeNanos = System.nanoTime()
    }

    fun onLlmFirstToken() {
        llmFirstTokenTimeNanos = System.nanoTime()
    }

    fun onTtsFirstAudio() {
        ttsFirstAudioTimeNanos = System.nanoTime()
    }

    fun onInterruptionTriggered() {
        interruptionTriggerNanos = System.nanoTime()
    }

    fun onInterruptionCompleted() {
        interruptionCompleteNanos = System.nanoTime()
    }

    fun computeBreakdown(): StageBreakdown {
        val sttMs = if (speechEndpointTimeNanos > 0 && sttFinalizedTimeNanos >= speechEndpointTimeNanos) {
            (sttFinalizedTimeNanos - speechEndpointTimeNanos) / 1_000_000
        } else 0

        val contextMs = if (sttFinalizedTimeNanos > 0 && contextResolvedTimeNanos >= sttFinalizedTimeNanos) {
            (contextResolvedTimeNanos - sttFinalizedTimeNanos) / 1_000_000
        } else 0

        val firstTokenMs = if (contextResolvedTimeNanos > 0 && llmFirstTokenTimeNanos >= contextResolvedTimeNanos) {
            (llmFirstTokenTimeNanos - contextResolvedTimeNanos) / 1_000_000
        } else 0

        val ttsMs = if (llmFirstTokenTimeNanos > 0 && ttsFirstAudioTimeNanos >= llmFirstTokenTimeNanos) {
            (ttsFirstAudioTimeNanos - llmFirstTokenTimeNanos) / 1_000_000
        } else 0

        val totalMs = if (speechEndpointTimeNanos > 0 && ttsFirstAudioTimeNanos >= speechEndpointTimeNanos) {
            (ttsFirstAudioTimeNanos - speechEndpointTimeNanos) / 1_000_000
        } else 0

        val interruptMs = if (interruptionTriggerNanos > 0 && interruptionCompleteNanos >= interruptionTriggerNanos) {
            (interruptionCompleteNanos - interruptionTriggerNanos) / 1_000_000
        } else null

        val breakdown = StageBreakdown(
            sttFinalizationMs = sttMs,
            contextResolutionMs = contextMs,
            llmTimeToFirstTokenMs = firstTokenMs,
            ttsFirstAudioMs = ttsMs,
            totalEndToEndMs = totalMs,
            interruptionLatencyMs = interruptMs
        )

        Log.i(TAG, "Latency breakdown: E2E=${totalMs}ms (STT=${sttMs}ms, LLM TTFT=${firstTokenMs}ms, TTS=${ttsMs}ms, Barge-in=${interruptMs ?: 0}ms)")
        return breakdown
    }

    fun reset() {
        speechEndpointTimeNanos = 0
        sttFinalizedTimeNanos = 0
        contextResolvedTimeNanos = 0
        llmFirstTokenTimeNanos = 0
        ttsFirstAudioTimeNanos = 0
        interruptionTriggerNanos = 0
        interruptionCompleteNanos = 0
    }
}
