package com.localagent.voice.storage

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.util.Log
import com.localagent.voice.conversation.ConversationTurn
import com.localagent.voice.conversation.InputSource
import com.localagent.voice.conversation.TurnStatus
import com.localagent.voice.privacy.KeystoreEncryptionManager

/**
 * Encrypted SQLite Database for Conversation Intelligence.
 *
 * Persists conversations, turns, and entities in app-private storage.
 * Encrypts all user messages and assistant responses at rest using hardware-backed
 * AES-256-GCM via KeystoreEncryptionManager.
 */
class EncryptedConversationDatabase(
    private val context: Context,
    private val encryptionManager: KeystoreEncryptionManager = KeystoreEncryptionManager()
) : SQLiteOpenHelper(context, DATABASE_NAME, null, DATABASE_VERSION) {

    companion object {
        private const val TAG = "EncryptedConversationDb"
        const val DATABASE_NAME = "kyvanta_conversations_encrypted.db"
        const val DATABASE_VERSION = 1

        const val TABLE_CONVERSATIONS = "conversations"
        const val TABLE_TURNS = "conversation_turns"
        const val TABLE_ENTITIES = "conversation_entities"
    }

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        Log.i(TAG, "Creating encrypted conversation schema")
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS $TABLE_CONVERSATIONS (
                conversation_id TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                summary TEXT,
                is_active INTEGER NOT NULL DEFAULT 1
            );
        """.trimIndent())

        db.execSQL("""
            CREATE TABLE IF NOT EXISTS $TABLE_TURNS (
                turn_id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                user_text_encrypted TEXT NOT NULL,
                assistant_full_encrypted TEXT,
                assistant_spoken_encrypted TEXT,
                status TEXT NOT NULL,
                source TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                completed_at INTEGER,
                FOREIGN KEY (conversation_id) REFERENCES $TABLE_CONVERSATIONS(conversation_id) ON DELETE CASCADE
            );
        """.trimIndent())

        db.execSQL("""
            CREATE TABLE IF NOT EXISTS $TABLE_ENTITIES (
                entity_id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                turn_id TEXT NOT NULL,
                entity_key TEXT NOT NULL,
                entity_value_encrypted TEXT NOT NULL,
                confidence REAL NOT NULL,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES $TABLE_CONVERSATIONS(conversation_id) ON DELETE CASCADE,
                FOREIGN KEY (turn_id) REFERENCES $TABLE_TURNS(turn_id) ON DELETE CASCADE
            );
        """.trimIndent())

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_turns_conv ON $TABLE_TURNS(conversation_id, created_at DESC);")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_entities_conv ON $TABLE_ENTITIES(conversation_id);")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Migration logic for future schema changes
    }

    // --- DAO Operations ---

    @Synchronized
    fun ensureConversation(conversationId: String) {
        val db = writableDatabase
        val values = ContentValues().apply {
            put("conversation_id", conversationId)
            put("created_at", System.currentTimeMillis())
            put("updated_at", System.currentTimeMillis())
            put("is_active", 1)
        }
        db.insertWithOnConflict(TABLE_CONVERSATIONS, null, values, SQLiteDatabase.CONFLICT_IGNORE)
    }

    @Synchronized
    fun insertTurn(turn: ConversationTurn) {
        ensureConversation(turn.conversationId)
        val db = writableDatabase

        val userEncrypted = encryptionManager.encrypt(turn.userText)
        val fullEncrypted = turn.assistantFullText?.let { encryptionManager.encrypt(it) }
        val spokenEncrypted = turn.assistantSpokenText?.let { encryptionManager.encrypt(it) }

        val values = ContentValues().apply {
            put("turn_id", turn.id)
            put("conversation_id", turn.conversationId)
            put("user_text_encrypted", userEncrypted)
            put("assistant_full_encrypted", fullEncrypted)
            put("assistant_spoken_encrypted", spokenEncrypted)
            put("status", turn.status.name)
            put("source", turn.source.name)
            put("created_at", turn.createdAt)
            put("completed_at", turn.completedAt)
        }

        db.insertWithOnConflict(TABLE_TURNS, null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    fun updateTurnResult(
        turnId: String,
        status: TurnStatus,
        fullText: String?,
        spokenText: String?,
        completedAt: Long = System.currentTimeMillis()
    ) {
        val db = writableDatabase
        val values = ContentValues().apply {
            put("status", status.name)
            put("completed_at", completedAt)
            if (fullText != null) {
                put("assistant_full_encrypted", encryptionManager.encrypt(fullText))
            }
            if (spokenText != null) {
                put("assistant_spoken_encrypted", encryptionManager.encrypt(spokenText))
            }
        }
        db.update(TABLE_TURNS, values, "turn_id = ?", arrayOf(turnId))
    }

    @Synchronized
    fun getRecentTurns(conversationId: String, limit: Int = 10): List<ConversationTurn> {
        val db = readableDatabase
        val turns = mutableListOf<ConversationTurn>()

        val cursor = db.query(
            TABLE_TURNS,
            null,
            "conversation_id = ?",
            arrayOf(conversationId),
            null,
            null,
            "created_at ASC",
            limit.toString()
        )

        cursor.use { c ->
            while (c.moveToNext()) {
                val turnId = c.getString(c.getColumnIndexOrThrow("turn_id"))
                val userEnc = c.getString(c.getColumnIndexOrThrow("user_text_encrypted"))
                val fullEnc = c.getString(c.getColumnIndexOrThrow("assistant_full_encrypted"))
                val spokenEnc = c.getString(c.getColumnIndexOrThrow("assistant_spoken_encrypted"))
                val statusStr = c.getString(c.getColumnIndexOrThrow("status"))
                val sourceStr = c.getString(c.getColumnIndexOrThrow("source"))
                val createdAt = c.getLong(c.getColumnIndexOrThrow("created_at"))
                val completedAt = if (c.isNull(c.getColumnIndexOrThrow("completed_at"))) null else c.getLong(c.getColumnIndexOrThrow("completed_at"))

                val userText = encryptionManager.decrypt(userEnc) ?: "[encrypted text unavailable]"
                val fullText = fullEnc?.let { encryptionManager.decrypt(it) }
                val spokenText = spokenEnc?.let { encryptionManager.decrypt(it) }

                turns.add(
                    ConversationTurn(
                        id = turnId,
                        conversationId = conversationId,
                        userText = userText,
                        assistantFullText = fullText,
                        assistantSpokenText = spokenText,
                        status = try { TurnStatus.valueOf(statusStr) } catch (_: Exception) { TurnStatus.COMPLETED },
                        source = try { InputSource.valueOf(sourceStr) } catch (_: Exception) { InputSource.VOICE_MIC },
                        createdAt = createdAt,
                        completedAt = completedAt
                    )
                )
            }
        }
        return turns
    }

    @Synchronized
    fun deleteConversation(conversationId: String) {
        val db = writableDatabase
        db.delete(TABLE_CONVERSATIONS, "conversation_id = ?", arrayOf(conversationId))
        Log.i(TAG, "Deleted conversation #$conversationId and cascaded turns")
    }

    @Synchronized
    fun deleteAllConversations() {
        val db = writableDatabase
        db.delete(TABLE_CONVERSATIONS, null, null)
        Log.i(TAG, "Cleared all conversations from encrypted database")
    }
}
