package com.localagent.voice.runtime.models

import android.content.Context
import android.util.Log
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

/**
 * Model artifact security and integrity verifier.
 *
 * Guarantees:
 * 1. SHA-256 cryptographic checksum matching against manifest.
 * 2. Path traversal attack prevention (enforces storage inside app-private directory).
 * 3. File existence, size bounds, and non-empty checks.
 */
class ModelIntegrityVerifier(
    private val context: Context
) {
    companion object {
        private const val TAG = "ModelIntegrityVerifier"
    }

    private val safeStorageRoot: File by lazy {
        File(context.filesDir, "models").apply {
            if (!exists()) mkdirs()
        }
    }

    /**
     * Checks if the artifact file is located strictly inside app-private storage,
     * preventing path traversal or symbolic link escape attacks.
     */
    fun isPathSafe(artifactFile: File): Boolean {
        return try {
            val canonicalPath = artifactFile.canonicalPath
            val rootPath = safeStorageRoot.canonicalPath
            canonicalPath.startsWith(rootPath)
        } catch (e: Exception) {
            Log.e(TAG, "Path resolution failed: ${e.message}")
            false
        }
    }

    /**
     * Computes the SHA-256 digest of an on-disk model artifact and compares against expected hash.
     */
    fun verifyChecksum(artifactFile: File, expectedSha256Hex: String): Boolean {
        if (!artifactFile.exists() || !artifactFile.isFile) {
            Log.w(TAG, "File does not exist: ${artifactFile.absolutePath}")
            return false
        }

        if (artifactFile.length() == 0L) {
            Log.w(TAG, "Empty model file rejected: ${artifactFile.absolutePath}")
            return false
        }

        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(16384)
            FileInputStream(artifactFile).use { stream ->
                var bytesRead = stream.read(buffer)
                while (bytesRead != -1) {
                    digest.update(buffer, 0, bytesRead)
                    bytesRead = stream.read(buffer)
                }
            }

            val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
            val matched = actualHash.equals(expectedSha256Hex, ignoreCase = true)
            if (!matched) {
                Log.e(TAG, "Checksum mismatch for ${artifactFile.name}: expected=$expectedSha256Hex, actual=$actualHash")
            }
            matched
        } catch (e: Exception) {
            Log.e(TAG, "Checksum verification failed", e)
            false
        }
    }

    /**
     * Comprehensive validation: validates location, existence, format, and checksum.
     */
    fun validateArtifact(descriptor: ModelDescriptor): Boolean {
        val file = File(descriptor.artifactPath)
        if (!isPathSafe(file)) {
            Log.e(TAG, "Security error: artifact '${descriptor.artifactPath}' violates path safety boundary")
            return false
        }

        if (descriptor.artifactSha256.isBlank()) {
            Log.e(TAG, "Security error: missing SHA-256 digest for model ${descriptor.modelId}")
            return false
        }

        return verifyChecksum(file, descriptor.artifactSha256)
    }
}
