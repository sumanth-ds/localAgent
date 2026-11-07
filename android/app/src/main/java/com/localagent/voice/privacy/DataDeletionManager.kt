package com.localagent.voice.privacy

import android.content.Context
import android.util.Log
import com.localagent.voice.storage.EncryptedConversationDatabase

/**
 * Manages privacy compliance and real cryptographic data deletion.
 */
class DataDeletionManager(
    private val context: Context,
    private val database: EncryptedConversationDatabase,
    private val encryptionManager: KeystoreEncryptionManager = KeystoreEncryptionManager()
) {
    companion object {
        private const val TAG = "DataDeletionManager"
    }

    /**
     * Deletes a specific conversation and all associated turns, entities, and summaries.
     */
    fun deleteConversation(conversationId: String) {
        Log.i(TAG, "Deleting conversation #$conversationId")
        database.deleteConversation(conversationId)
    }

    /**
     * Complete wipe of all conversations, resetting encryption keys.
     */
    fun clearAllData(): Boolean {
        return try {
            Log.w(TAG, "Initiating complete cryptographic wipe of all conversation data")
            database.deleteAllConversations()

            // Delete physical database file from app-private storage
            context.deleteDatabase(EncryptedConversationDatabase.DATABASE_NAME)

            // Destroy master encryption key in Android Keystore
            encryptionManager.destroyMasterKey()

            Log.i(TAG, "Cryptographic wipe completed successfully")
            true
        } catch (e: Exception) {
            Log.e(TAG, "Error executing cryptographic data wipe", e)
            false
        }
    }
}
