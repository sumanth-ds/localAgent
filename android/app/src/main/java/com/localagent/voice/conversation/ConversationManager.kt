package com.localagent.voice.conversation

import android.content.Context
import android.util.Log
import com.localagent.voice.privacy.DataDeletionManager
import com.localagent.voice.storage.EncryptedConversationDatabase
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Authoritative Conversation Intelligence Coordinator.
 *
 * Unified backend servicing both Voice Mode and Chat Screen.
 * Coordinates:
 * - Incomplete speech filtering
 * - Follow-up and reference resolution
 * - Context building & token budgeting
 * - Interrupted turn scrubbing (unspoken text exclusion)
 * - Encrypted SQLite storage with Android Keystore AES-256
 */
class ConversationManager(
    private val context: Context,
    private val database: EncryptedConversationDatabase = EncryptedConversationDatabase(context),
    private val deletionManager: DataDeletionManager = DataDeletionManager(context, database)
) {
    companion object {
        private const val TAG = "ConversationManager"
        private var instance: ConversationManager? = null

        @Synchronized
        fun getInstance(context: Context): ConversationManager {
            return instance ?: ConversationManager(context.applicationContext).also {
                instance = it
            }
        }
    }

    private val contextResolver = ContextResolver()
    private val contextBuilder = ContextBuilder()
    private val speechHandler = IncompleteSpeechHandler()

    // In-memory conversation state cache for low-latency active turn lookups
    private val activeStates = ConcurrentHashMap<String, ConversationState>()

    @Synchronized
    fun getOrCreateState(conversationId: String): ConversationState {
        return activeStates.getOrPut(conversationId) {
            val turnsFromDb = database.getRecentTurns(conversationId, limit = 20)
            ConversationState(
                conversationId = conversationId,
                turns = turnsFromDb,
                lastAssistantResponse = turnsFromDb.lastOrNull { !it.assistantFullText.isNullOrBlank() }?.assistantFullText
            )
        }
    }

    /**
     * Evaluates incoming utterance completeness.
     */
    fun evaluateSpeech(utterance: String): IncompleteSpeechHandler.CompletenessResult {
        return speechHandler.evaluate(utterance)
    }

    /**
     * Resolves references ("the second one", "why?", "make it shorter", "no, I meant...")
     * against current conversation state.
     */
    fun resolveContext(conversationId: String, utterance: String): ContextResolver.ContextResolution {
        val state = getOrCreateState(conversationId)
        val resolution = contextResolver.resolve(state, utterance)
        Log.i(TAG, "Context resolved for conv=$conversationId: intent=${resolution.intent.name}, text='${resolution.resolvedUtterance}'")
        return resolution
    }

    /**
     * Prepares bounded context for local LLM inference with token budgeting.
     */
    fun buildContext(conversationId: String, resolvedPrompt: String): ContextBuilder.BuiltLlmContext {
        val state = getOrCreateState(conversationId)
        return contextBuilder.build(state, resolvedPrompt)
    }

    /**
     * Registers a new turn when the user inputs a message (via Voice or Chat screen).
     */
    @Synchronized
    fun startTurn(conversationId: String, userText: String, source: InputSource): ConversationTurn {
        val turnId = "turn_${UUID.randomUUID().toString().substring(0, 8)}"
        val turn = ConversationTurn(
            id = turnId,
            conversationId = conversationId,
            userText = userText,
            status = TurnStatus.PROCESSING,
            source = source,
            createdAt = System.currentTimeMillis()
        )

        // Persist immediately in encrypted database
        database.insertTurn(turn)

        // Update in-memory state
        val state = getOrCreateState(conversationId)
        val updatedTurns = state.turns + turn
        activeStates[conversationId] = state.copy(
            activeTurnId = turnId,
            turns = updatedTurns,
            updatedAt = System.currentTimeMillis()
        )

        Log.i(TAG, "Started turn #$turnId for conv=$conversationId via ${source.name}")
        return turn
    }

    /**
     * Finalizes turn when model finishes generation and speech/chat delivery is complete.
     */
    @Synchronized
    fun completeTurn(turnId: String, conversationId: String, fullResponse: String, spokenResponse: String? = null) {
        database.updateTurnResult(
            turnId = turnId,
            status = TurnStatus.COMPLETED,
            fullText = fullResponse,
            spokenText = spokenResponse ?: fullResponse
        )

        val state = getOrCreateState(conversationId)
        val updatedTurns = state.turns.map {
            if (it.id == turnId) {
                it.copy(
                    assistantFullText = fullResponse,
                    assistantSpokenText = spokenResponse ?: fullResponse,
                    status = TurnStatus.COMPLETED,
                    completedAt = System.currentTimeMillis()
                )
            } else it
        }

        activeStates[conversationId] = state.copy(
            activeTurnId = null,
            turns = updatedTurns,
            lastAssistantResponse = fullResponse,
            updatedAt = System.currentTimeMillis()
        )
        Log.i(TAG, "Completed turn #$turnId for conv=$conversationId")
    }

    /**
     * Interrupted Turn Scrubber:
     * When user interrupts during speech, stores ONLY the text that was actually spoken.
     * Prevents the assistant from hallucinating that unspoken text was heard by the user.
     */
    @Synchronized
    fun interruptTurn(turnId: String, conversationId: String, spokenResponse: String?) {
        Log.i(TAG, "Interrupting turn #$turnId: scrubbing unspoken text")
        database.updateTurnResult(
            turnId = turnId,
            status = TurnStatus.INTERRUPTED,
            fullText = spokenResponse,
            spokenText = spokenResponse
        )

        val state = getOrCreateState(conversationId)
        val updatedTurns = state.turns.map {
            if (it.id == turnId) {
                it.copy(
                    assistantFullText = spokenResponse,
                    assistantSpokenText = spokenResponse,
                    status = TurnStatus.INTERRUPTED,
                    completedAt = System.currentTimeMillis()
                )
            } else it
        }

        activeStates[conversationId] = state.copy(
            activeTurnId = null,
            turns = updatedTurns,
            lastAssistantResponse = spokenResponse,
            updatedAt = System.currentTimeMillis()
        )
    }

    /**
     * Retrieves recent turns for UI display (both Voice and Chat screens).
     */
    fun getRecentTurns(conversationId: String, limit: Int = 20): List<ConversationTurn> {
        return getOrCreateState(conversationId).getEffectiveHistory(limit)
    }

    /**
     * Clears a single conversation from memory and encrypted database.
     */
    @Synchronized
    fun clearConversation(conversationId: String) {
        deletionManager.deleteConversation(conversationId)
        activeStates.remove(conversationId)
        Log.i(TAG, "Cleared conversation #$conversationId from memory and storage")
    }

    /**
     * Cryptographic wipe: deletes all records, removes DB file, and destroys Keystore master key.
     */
    @Synchronized
    fun clearAllData(): Boolean {
        activeStates.clear()
        return deletionManager.clearAllData()
    }
}
