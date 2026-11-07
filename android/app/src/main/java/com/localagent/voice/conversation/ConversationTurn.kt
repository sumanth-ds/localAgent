package com.localagent.voice.conversation

/**
 * Represents a single turn in a conversation.
 * Shared across both Voice Mode and Chat Page.
 */
data class ConversationTurn(
    val id: String,
    val conversationId: String,
    val userText: String,
    val assistantFullText: String? = null,
    /** Crucial: stores ONLY text actually presented/spoken to the user before interruption */
    val assistantSpokenText: String? = null,
    val status: TurnStatus = TurnStatus.RECOGNIZED,
    val source: InputSource = InputSource.VOICE_MIC,
    val createdAt: Long = System.currentTimeMillis(),
    val completedAt: Long? = null
)

enum class TurnStatus {
    RECOGNIZED,    // Input received and finalized
    PROCESSING,    // Context resolved, model generation in progress
    COMPLETED,     // Full response delivered without interruption
    INTERRUPTED,   // User barged in; only assistantSpokenText is retained in history
    CANCELLED,     // Aborted before delivery began
    FAILED         // Execution or model error
}

enum class InputSource {
    VOICE_MIC,
    TEXT_CHAT,
    SYSTEM_INTENT
}
