package expo.modules.localai.runtime

sealed class RuntimeEvent {
    abstract val requestId: String

    data class Token(
        override val requestId: String,
        val text: String
    ) : RuntimeEvent()

    data class Completed(
        override val requestId: String,
        val fullText: String,
        val timeToFirstTokenMs: Long,
        val decodeTokensPerSec: Double,
        val totalTokens: Int
    ) : RuntimeEvent()

    data class Cancelled(
        override val requestId: String
    ) : RuntimeEvent()

    data class Error(
        override val requestId: String,
        val message: String
    ) : RuntimeEvent()

    fun toMap(): Map<String, Any?> = when (this) {
        is Token -> mapOf(
            "type" to "token",
            "requestId" to requestId,
            "text" to text
        )
        is Completed -> mapOf(
            "type" to "completed",
            "requestId" to requestId,
            "fullText" to fullText,
            "timeToFirstTokenMs" to timeToFirstTokenMs,
            "decodeTokensPerSec" to decodeTokensPerSec,
            "totalTokens" to totalTokens
        )
        is Cancelled -> mapOf(
            "type" to "cancelled",
            "requestId" to requestId
        )
        is Error -> mapOf(
            "type" to "error",
            "requestId" to requestId,
            "error" to message
        )
    }
}
