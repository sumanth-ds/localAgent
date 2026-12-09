package com.localagent.voice.conversation

/**
 * Evaluates whether an incoming user utterance is complete,
 * an incomplete fragment that needs more time, or an ambiguous request requiring clarification.
 */
class IncompleteSpeechHandler {

    enum class SpeechCompleteness {
        COMPLETE,
        WAIT_CONTINUATION,
        REQUIRES_CLARIFICATION
    }

    data class CompletenessResult(
        val status: SpeechCompleteness,
        val clarificationQuestion: String? = null,
        val waitDurationMs: Long = 0L
    )

    private val trailingConjunctions = listOf("and", "and then", "or", "also", "then", "plus", "with", "but")
    private val trailingPrepositions = listOf("to", "for", "about", "in", "at", "from", "on")

    fun evaluate(utterance: String): CompletenessResult {
        val trimmed = utterance.trim()
        val lower = trimmed.lowercase()

        // Very short fragments that cannot be stand-alone queries
        if (trimmed.isEmpty()) {
            return CompletenessResult(SpeechCompleteness.WAIT_CONTINUATION, waitDurationMs = 1000L)
        }

        // Check trailing conjunction: "Open settings and..."
        for (conj in trailingConjunctions) {
            if (lower.endsWith(" $conj") || lower == conj) {
                return CompletenessResult(
                    status = SpeechCompleteness.WAIT_CONTINUATION,
                    waitDurationMs = 850L
                )
            }
        }

        // Check trailing preposition: "Send an email to..." / "Set an alarm for..."
        for (prep in trailingPrepositions) {
            if (lower.endsWith(" $prep") || lower == prep) {
                val action = trimmed.removeSuffix(" $prep").trim()
                return CompletenessResult(
                    status = SpeechCompleteness.REQUIRES_CLARIFICATION,
                    clarificationQuestion = "Could you specify who or what you would like to $action?"
                )
            }
        }

        return CompletenessResult(SpeechCompleteness.COMPLETE)
    }
}
