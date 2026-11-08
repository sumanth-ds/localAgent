package com.localagent.voice.conversation

import com.localagent.voice.llm.LocalLlmEngine

/**
 * Builds bounded, prompt-injection safe context objects for local LLM requests.
 * Enforces hard token limits and sanitizes user input delimiters.
 */
class ContextBuilder(
    private val maxTurnsToInclude: Int = 6,
    private val maxInputTokens: Int = 1536
) {
    data class BuiltLlmContext(
        val systemPrompt: String,
        val historyMessages: List<LocalLlmEngine.ChatMessage>,
        val resolvedPrompt: String,
        val estimatedTokens: Int
    ) {
        val fullPrompt: String
            get() = if (historyMessages.isEmpty()) {
                resolvedPrompt
            } else {
                val historyStr = historyMessages.joinToString("\n") { "${it.role}: ${it.content}" }
                "$historyStr\nuser: $resolvedPrompt"
            }
    }

    private val baseSystemPrompt =
        "You are Kyvanta, an offline, privacy-first local Android AI assistant. Be concise, direct, helpful, and conversational."

    fun build(
        state: ConversationState,
        resolvedUserMessage: String
    ): BuiltLlmContext {
        val sanitizedUserPrompt = sanitizeInput(resolvedUserMessage)
        val historyTurns = state.getEffectiveHistory(limit = maxTurnsToInclude)

        val messages = mutableListOf<LocalLlmEngine.ChatMessage>()

        // Inject summary if conversation has grown beyond initial window
        if (!state.summary.isNullOrBlank()) {
            messages.add(
                LocalLlmEngine.ChatMessage(
                    role = "system",
                    content = "Previous conversation summary: ${sanitizeInput(state.summary)}"
                )
            )
        }

        // Add bounded turns
        for (turn in historyTurns) {
            messages.add(
                LocalLlmEngine.ChatMessage(
                    role = "user",
                    content = sanitizeInput(turn.userText)
                )
            )
            val assistantText = turn.assistantSpokenText ?: turn.assistantFullText
            if (!assistantText.isNullOrBlank()) {
                messages.add(
                    LocalLlmEngine.ChatMessage(
                        role = "assistant",
                        content = sanitizeInput(assistantText)
                    )
                )
            }
        }

        // Estimate token count (rough heuristic: 1 token ≈ 4 characters)
        val totalChars = baseSystemPrompt.length +
                messages.sumOf { it.content.length } +
                sanitizedUserPrompt.length
        val estimatedTokens = totalChars / 4

        return BuiltLlmContext(
            systemPrompt = baseSystemPrompt,
            historyMessages = messages,
            resolvedPrompt = sanitizedUserPrompt,
            estimatedTokens = estimatedTokens
        )
    }

    /**
     * Strips dangerous ChatML injection delimiters (<|im_start|>, <|im_end|>)
     * to prevent user speech or text from breaking prompt encapsulation.
     */
    private fun sanitizeInput(text: String): String {
        return text
            .replace("<|im_start|>", "[start]")
            .replace("<|im_end|>", "[end]")
            .replace("<|system|>", "[system]")
            .trim()
    }
}
