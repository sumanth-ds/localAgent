package expo.modules.agenttools.policy

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Single Authoritative Confirmation Service (Native Kotlin).
 *
 * Owns issuing, storing, validating, revoking, and atomically consuming
 * parameter-bound confirmation challenges for native-executed actions.
 * TypeScript UI only requests challenges and submits user confirmation;
 * it never owns authoritative challenge state.
 */
object ConfirmationAuthority {
    enum class ChallengeState {
        ISSUED,
        CONSUMED,
        EXPIRED,
        REVOKED
    }

    data class ChallengeRecord(
        val confirmationId: String,
        val requestId: String,
        val taskId: String,
        val actionHash: String,
        val nonce: String,
        val expiresAt: Long,
        @Volatile var state: ChallengeState = ChallengeState.ISSUED
    )

    data class ValidationResult(
        val valid: Boolean,
        val state: ChallengeState?,
        val reason: String
    )

    private const val DEFAULT_TTL_MS = 120_000L
    private val secureRandom = SecureRandom()
    private val challenges = ConcurrentHashMap<String, ChallengeRecord>()

    fun canonicalizeAction(
        app: String,
        packageName: String?,
        operation: String,
        target: String?,
        parametersJson: String
    ): String {
        val parsedParams = try {
            JSONObject(if (parametersJson.isBlank()) "{}" else parametersJson)
        } catch (_: Exception) {
            JSONObject()
        }
        val canonical = JSONObject().apply {
            put("app", app.trim().lowercase())
            put("packageName", (packageName ?: "").trim().lowercase())
            put("operation", operation.trim().uppercase())
            put("target", (target ?: "").trim())
            put("parameters", sortJsonObject(parsedParams))
        }
        return canonical.toString()
    }

    fun computeActionHash(
        app: String,
        packageName: String?,
        operation: String,
        target: String?,
        parametersJson: String
    ): String {
        val canonical = canonicalizeAction(app, packageName, operation, target, parametersJson)
        val digest = MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun issueChallenge(
        requestId: String,
        taskId: String,
        app: String,
        packageName: String?,
        operation: String,
        target: String?,
        parametersJson: String,
        ttlMs: Long = DEFAULT_TTL_MS,
        nowMs: Long = System.currentTimeMillis()
    ): ChallengeRecord {
        val nonceBytes = ByteArray(16)
        secureRandom.nextBytes(nonceBytes)
        val nonce = nonceBytes.joinToString("") { "%02x".format(it) }
        val actionHash = computeActionHash(app, packageName, operation, target, parametersJson)
        val record = ChallengeRecord(
            confirmationId = "conf_${UUID.randomUUID()}",
            requestId = requestId,
            taskId = taskId,
            actionHash = actionHash,
            nonce = nonce,
            expiresAt = nowMs + ttlMs.coerceAtLeast(1_000L),
            state = ChallengeState.ISSUED
        )
        challenges[record.confirmationId] = record
        return record
    }

    /**
     * Atomically validates and consumes a challenge. Concurrent taps produce at most one winner.
     */
    @Synchronized
    fun consumeChallenge(
        confirmationId: String,
        expectedActionHash: String? = null,
        nowMs: Long = System.currentTimeMillis()
    ): ValidationResult {
        val record = challenges[confirmationId]
            ?: return ValidationResult(false, null, "Confirmation challenge not found or invalidated after restart.")

        if (record.state == ChallengeState.REVOKED) {
            return ValidationResult(false, ChallengeState.REVOKED, "Confirmation challenge was revoked.")
        }
        if (record.state == ChallengeState.CONSUMED) {
            return ValidationResult(false, ChallengeState.CONSUMED, "Confirmation challenge was already consumed.")
        }
        if (nowMs > record.expiresAt) {
            record.state = ChallengeState.EXPIRED
            return ValidationResult(false, ChallengeState.EXPIRED, "Confirmation challenge expired.")
        }
        if (expectedActionHash != null && record.actionHash != expectedActionHash) {
            record.state = ChallengeState.REVOKED
            return ValidationResult(false, ChallengeState.REVOKED, "Action parameters changed; confirmation invalidated.")
        }

        record.state = ChallengeState.CONSUMED
        return ValidationResult(true, ChallengeState.CONSUMED, "Confirmation authorized.")
    }

    /**
     * Re-validates at the native execution boundary against the exact action about to execute.
     */
    fun validateConsumedForExecution(
        confirmationId: String,
        taskId: String,
        requestId: String,
        app: String,
        packageName: String?,
        operation: String,
        target: String?,
        parametersJson: String,
        nowMs: Long = System.currentTimeMillis()
    ): ValidationResult {
        val record = challenges[confirmationId]
            ?: return ValidationResult(false, null, "No authoritative confirmation record found.")

        if (record.taskId != taskId || record.requestId != requestId) {
            return ValidationResult(false, record.state, "Confirmation challenge does not match task/request.")
        }
        if (record.state != ChallengeState.CONSUMED) {
            return ValidationResult(false, record.state, "Confirmation challenge is not in CONSUMED state (${record.state}).")
        }
        if (nowMs > record.expiresAt) {
            return ValidationResult(false, ChallengeState.EXPIRED, "Consumed confirmation expired before execution.")
        }

        val actualHash = computeActionHash(app, packageName, operation, target, parametersJson)
        if (record.actionHash != actualHash) {
            return ValidationResult(false, ChallengeState.REVOKED, "Action parameters do not match confirmed action.")
        }

        return ValidationResult(true, ChallengeState.CONSUMED, "Authorized for exact action execution.")
    }

    @Synchronized
    fun revokeForTask(taskId: String): Int {
        var count = 0
        challenges.values.forEach { record ->
            if (record.taskId == taskId && record.state == ChallengeState.ISSUED) {
                record.state = ChallengeState.REVOKED
                count++
            }
        }
        return count
    }

    fun getChallengeState(confirmationId: String): ChallengeState? = challenges[confirmationId]?.state

    fun clearForTesting() {
        challenges.clear()
    }

    private fun sortJsonObject(obj: JSONObject): JSONObject {
        val sorted = JSONObject()
        val keys = obj.keys().asSequence().toList().sorted()
        for (key in keys) {
            val value = obj.get(key)
            sorted.put(
                key,
                when (value) {
                    is JSONObject -> sortJsonObject(value)
                    is JSONArray -> sortJsonArray(value)
                    else -> value
                }
            )
        }
        return sorted
    }

    private fun sortJsonArray(arr: JSONArray): JSONArray {
        val out = JSONArray()
        for (i in 0 until arr.length()) {
            val v = arr.get(i)
            out.put(
                when (v) {
                    is JSONObject -> sortJsonObject(v)
                    is JSONArray -> sortJsonArray(v)
                    else -> v
                }
            )
        }
        return out
    }
}
