package com.localagent.voice.conversation

import android.util.Log

/**
 * Resolves follow-up questions, pronouns, ordinals ("the second one"),
 * corrections, and ellipses against recent conversation state.
 *
 * Used identically by both Voice Mode and Chat Page.
 */
class ContextResolver {

    companion object {
        private const val TAG = "ContextResolver"
    }

    enum class FollowUpIntent {
        DIRECT_QUERY,
        EXPLAIN_PREVIOUS_ITEM,
        ELABORATE_REASON,
        REVISE_CONCISE,
        CORRECT_PREVIOUS,
        CONTINUE_PREVIOUS,
        CLEAR_CONTEXT
    }

    data class ContextResolution(
        val intent: FollowUpIntent,
        val resolvedUtterance: String,
        val referencedTurnIds: List<String> = emptyList(),
        val referencedEntities: Map<String, String> = emptyMap(),
        val confidence: Float,
        val requiresClarification: Boolean = false,
        val clarificationQuestion: String? = null
    )

    private val ordinalWords = mapOf(
        "first" to 0, "1st" to 0,
        "second" to 1, "2nd" to 1,
        "third" to 2, "3rd" to 2,
        "fourth" to 3, "4th" to 3,
        "last" to -1
    )

    /**
     * Resolves an incoming user utterance against recent conversation state.
     */
    fun resolve(state: ConversationState, rawUtterance: String): ContextResolution {
        val trimmed = rawUtterance.trim()
        val lower = trimmed.lowercase()
        val recentTurns = state.getEffectiveHistory(limit = 4)
        val lastTurn = recentTurns.lastOrNull()

        // 1. Check for "Forget that" / "Clear context"
        if (lower == "forget that" || lower == "start over" || lower == "clear context" || lower == "clear memory") {
            return ContextResolution(
                intent = FollowUpIntent.CLEAR_CONTEXT,
                resolvedUtterance = "Clear the current conversational context.",
                confidence = 0.98f
            )
        }

        // 2. Check for "Make it shorter" / "Summarize that"
        if (lower.contains("make it shorter") || lower.contains("too long") || lower.contains("summarize that") || lower.contains("be more concise")) {
            val targetResponse = lastTurn?.assistantFullText ?: ""
            return if (targetResponse.isNotEmpty()) {
                ContextResolution(
                    intent = FollowUpIntent.REVISE_CONCISE,
                    resolvedUtterance = "Please summarize your previous answer more concisely: \"$targetResponse\"",
                    referencedTurnIds = listOfNotNull(lastTurn?.id),
                    confidence = 0.95f
                )
            } else {
                ContextResolution(
                    intent = FollowUpIntent.DIRECT_QUERY,
                    resolvedUtterance = trimmed,
                    confidence = 0.50f,
                    requiresClarification = true,
                    clarificationQuestion = "What would you like me to make shorter?"
                )
            }
        }

        // 3. Check for "Why?" / "Why is that?"
        if (lower == "why" || lower == "why?" || lower == "why is that" || lower == "why is that?") {
            val targetResponse = lastTurn?.assistantFullText ?: ""
            return if (targetResponse.isNotEmpty()) {
                ContextResolution(
                    intent = FollowUpIntent.ELABORATE_REASON,
                    resolvedUtterance = "Why is that the case regarding: \"$targetResponse\"?",
                    referencedTurnIds = listOfNotNull(lastTurn?.id),
                    confidence = 0.92f
                )
            } else {
                ContextResolution(
                    intent = FollowUpIntent.DIRECT_QUERY,
                    resolvedUtterance = trimmed,
                    confidence = 0.40f,
                    requiresClarification = true,
                    clarificationQuestion = "Could you specify what you are asking why about?"
                )
            }
        }

        // 4. Check for "Continue" / "Go on"
        if (lower == "continue" || lower == "go on" || lower == "more" || lower == "tell me more") {
            val targetResponse = lastTurn?.assistantFullText ?: ""
            return ContextResolution(
                intent = FollowUpIntent.CONTINUE_PREVIOUS,
                resolvedUtterance = "Please continue where you left off regarding: \"$targetResponse\"",
                referencedTurnIds = listOfNotNull(lastTurn?.id),
                confidence = 0.90f
            )
        }

        // 5. Check for Ordinal References: "the second one", "explain the first one", "what about the third"
        val ordinalMatch = findOrdinalMatch(lower)
        if (ordinalMatch != null && lastTurn?.assistantFullText != null) {
            val candidates = extractListCandidates(lastTurn.assistantFullText)
            val index = ordinalMatch.second
            val selectedItem = if (index == -1 && candidates.isNotEmpty()) {
                candidates.last()
            } else if (index in candidates.indices) {
                candidates[index]
            } else {
                null
            }

            if (selectedItem != null) {
                val topic = extractActiveTopic(lastTurn.userText)
                val resolved = "Explain the $selectedItem limitation/aspect of $topic."
                Log.i(TAG, "Resolved ordinal reference '${ordinalMatch.first}' to '$selectedItem' (topic: $topic)")
                return ContextResolution(
                    intent = FollowUpIntent.EXPLAIN_PREVIOUS_ITEM,
                    resolvedUtterance = resolved,
                    referencedTurnIds = listOf(lastTurn.id),
                    referencedEntities = mapOf("selected_item" to selectedItem, "topic" to topic),
                    confidence = 0.94f
                )
            } else if (candidates.size > 1) {
                return ContextResolution(
                    intent = FollowUpIntent.EXPLAIN_PREVIOUS_ITEM,
                    resolvedUtterance = trimmed,
                    confidence = 0.65f,
                    requiresClarification = true,
                    clarificationQuestion = "Did you mean ${candidates.take(2).joinToString(" or ")}?"
                )
            }
        }

        // 6. Check for Topic Correction: "No, I meant Android" / "I meant the other one"
        if (lower.startsWith("no, i meant ") || lower.startsWith("i meant ")) {
            val correctedEntity = trimmed.replace(Regex("^(?i)(no,\\s*)?i meant\\s+"), "").trim()
            val priorUserQuery = lastTurn?.userText ?: ""
            val resolved = "Correcting previous query '$priorUserQuery' with: '$correctedEntity'."
            return ContextResolution(
                intent = FollowUpIntent.CORRECT_PREVIOUS,
                resolvedUtterance = resolved,
                referencedTurnIds = listOfNotNull(lastTurn?.id),
                referencedEntities = mapOf("corrected_entity" to correctedEntity),
                confidence = 0.91f
            )
        }

        // 7. Standalone Direct Query
        return ContextResolution(
            intent = FollowUpIntent.DIRECT_QUERY,
            resolvedUtterance = trimmed,
            confidence = 1.0f
        )
    }

    private fun findOrdinalMatch(text: String): Pair<String, Int>? {
        for ((word, index) in ordinalWords) {
            if (text.contains(word)) {
                return Pair(word, index)
            }
        }
        return null
    }

    /**
     * Extracts numbered or comma-separated items from the previous response.
     * Example: "Its limitations include degradation, cost, and safety constraints." -> ["degradation", "cost", "safety constraints"]
     */
    private fun extractListCandidates(text: String): List<String> {
        // Check for numbered lists: 1. ..., 2. ...
        val numberedRegex = Regex("(?m)^\\s*\\d+[.)]\\s*(.+)$")
        val numberedMatches = numberedRegex.findAll(text).map { it.groupValues[1].trim() }.toList()
        if (numberedMatches.isNotEmpty()) {
            return numberedMatches
        }

        // Check for "include/including X, Y, and Z"
        val includeRegex = Regex("(?i)(?:include|including|such as|are)\\s+([^.]*)")
        val match = includeRegex.find(text)
        if (match != null) {
            val listPart = match.groupValues[1]
            return listPart.split(Regex(",\\s*|\\s+and\\s+"))
                .map { it.trim().removePrefix("and ") }
                .filter { it.isNotEmpty() }
        }

        // Default comma split
        return text.split(Regex("[,;]")).map { it.trim() }.filter { it.split(" ").size in 1..4 }
    }

    private fun extractActiveTopic(userText: String): String {
        return userText
            .replace(Regex("(?i)^(explain|what is|how does|tell me about|what are)\\s+"), "")
            .replace(Regex("(?i)\\s+(work|function|mean)\\??$"), "")
            .trim()
    }
}
