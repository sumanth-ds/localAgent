package com.localagent.voice.conversation

/**
 * Immutable conversation state model.
 * The authoritative source of truth for both Voice Assistant and Chat Screen.
 */
data class ConversationState(
    val conversationId: String,
    val activeTurnId: String? = null,
    val turns: List<ConversationTurn> = emptyList(),
    val summary: String? = null,
    val entities: Map<String, String> = emptyMap(),
    val lastAssistantResponse: String? = null,
    val pendingClarification: String? = null,
    val updatedAt: Long = System.currentTimeMillis()
) {
    /**
     * Returns only valid historical turns, ensuring interrupted turns only expose
     * text that was actually spoken/delivered to the user.
     */
    fun getEffectiveHistory(limit: Int = 8): List<ConversationTurn> {
        return turns
            .filter { it.status == TurnStatus.COMPLETED || it.status == TurnStatus.INTERRUPTED }
            .takeLast(limit)
            .map { turn ->
                if (turn.status == TurnStatus.INTERRUPTED && turn.assistantSpokenText != null) {
                    turn.copy(assistantFullText = turn.assistantSpokenText)
                } else {
                    turn
                }
            }
    }
}
