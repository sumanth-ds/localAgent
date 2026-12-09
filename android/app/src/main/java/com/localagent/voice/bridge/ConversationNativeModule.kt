package com.localagent.voice.bridge

import com.facebook.react.bridge.*
import com.localagent.voice.conversation.ConversationManager
import com.localagent.voice.conversation.InputSource

/**
 * Turbo / Native Module exposing the Conversation Intelligence Layer and Encrypted SQLite
 * to React Native. Used directly by the Chat Screen and Voice Assistant.
 */
class ConversationNativeModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "ConversationNativeModule"
    }

    override fun getName(): String = NAME

    private val conversationManager by lazy {
        ConversationManager.getInstance(reactContext)
    }

    @ReactMethod
    fun resolveContext(conversationId: String, utterance: String, promise: Promise) {
        try {
            val res = conversationManager.resolveContext(conversationId, utterance)
            val map = Arguments.createMap().apply {
                putString("intent", res.intent.name)
                putString("resolvedUtterance", res.resolvedUtterance)
                putDouble("confidence", res.confidence.toDouble())
                putBoolean("requiresClarification", res.requiresClarification)
                putString("clarificationQuestion", res.clarificationQuestion)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("RESOLVE_CONTEXT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun startTurn(conversationId: String, userText: String, source: String, promise: Promise) {
        try {
            val inputSource = try {
                InputSource.valueOf(source.uppercase())
            } catch (_: Exception) {
                InputSource.TEXT_CHAT
            }
            val turn = conversationManager.startTurn(conversationId, userText, inputSource)
            val map = Arguments.createMap().apply {
                putString("id", turn.id)
                putString("conversationId", turn.conversationId)
                putString("userText", turn.userText)
                putString("status", turn.status.name)
                putDouble("createdAt", turn.createdAt.toDouble())
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("START_TURN_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun completeTurn(turnId: String, conversationId: String, fullResponse: String, spokenResponse: String?, promise: Promise) {
        try {
            conversationManager.completeTurn(turnId, conversationId, fullResponse, spokenResponse)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("COMPLETE_TURN_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun interruptTurn(turnId: String, conversationId: String, spokenResponse: String?, promise: Promise) {
        try {
            conversationManager.interruptTurn(turnId, conversationId, spokenResponse)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("INTERRUPT_TURN_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getRecentTurns(conversationId: String, limit: Int, promise: Promise) {
        try {
            val turns = conversationManager.getRecentTurns(conversationId, limit)
            val array = Arguments.createArray()
            for (turn in turns) {
                val map = Arguments.createMap().apply {
                    putString("id", turn.id)
                    putString("conversationId", turn.conversationId)
                    putString("userText", turn.userText)
                    putString("assistantFullText", turn.assistantFullText)
                    putString("assistantSpokenText", turn.assistantSpokenText)
                    putString("status", turn.status.name)
                    putString("source", turn.source.name)
                    putDouble("createdAt", turn.createdAt.toDouble())
                }
                array.pushMap(map)
            }
            promise.resolve(array)
        } catch (e: Exception) {
            promise.reject("GET_RECENT_TURNS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun clearConversation(conversationId: String, promise: Promise) {
        try {
            conversationManager.clearConversation(conversationId)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CLEAR_CONVERSATION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun clearAllData(promise: Promise) {
        try {
            val success = conversationManager.clearAllData()
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("CLEAR_ALL_DATA_ERROR", e.message, e)
        }
    }
}
