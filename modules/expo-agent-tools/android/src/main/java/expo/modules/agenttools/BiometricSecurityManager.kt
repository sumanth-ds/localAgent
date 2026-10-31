package expo.modules.agenttools

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyFactory
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object BiometricSecurityManager {
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val MASTER_KEY_ALIAS = "LocalAgent_MasterBiometricKey_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_TAG_LENGTH = 128

    @Volatile
    var isAppLocked: Boolean = false

    fun canAuthenticate(context: Context): String {
        val biometricManager = BiometricManager.from(context)
        val pm = context.packageManager

        val hasFingerprintHardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)
        } else false

        val hasFaceHardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            pm.hasSystemFeature(PackageManager.FEATURE_FACE)
        } else false

        val hasIrisHardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            pm.hasSystemFeature(PackageManager.FEATURE_IRIS)
        } else false

        val strongAuthStatus = biometricManager.canAuthenticate(Authenticators.BIOMETRIC_STRONG)
        val weakOrDeviceAuthStatus = biometricManager.canAuthenticate(Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL)

        val supportedTypes = JSONArray().apply {
            if (hasFingerprintHardware) put("fingerprint")
            if (hasFaceHardware) put("face")
            if (hasIrisHardware) put("iris")
        }

        val isHardwareAvailable = strongAuthStatus != BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE &&
                                  strongAuthStatus != BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE
        val hasEnrolledBiometrics = strongAuthStatus == BiometricManager.BIOMETRIC_SUCCESS ||
                                   strongAuthStatus == BiometricManager.BIOMETRIC_STATUS_UNKNOWN

        val isKeyHardwareBacked = isHardwareBackedKey()

        val json = JSONObject().apply {
            put("status", when (strongAuthStatus) {
                BiometricManager.BIOMETRIC_SUCCESS -> "success"
                BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "no_hardware"
                BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "hw_unavailable"
                BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
                BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> "security_update_required"
                else -> "unknown"
            })
            put("deviceCredentialAllowed", weakOrDeviceAuthStatus == BiometricManager.BIOMETRIC_SUCCESS)
            put("supportedTypes", supportedTypes)
            put("isHardwareAvailable", isHardwareAvailable)
            put("hasEnrolledBiometrics", hasEnrolledBiometrics)
            put("isHardwareBacked", isKeyHardwareBacked)
        }
        return json.toString()
    }

    fun isHardwareBackedKey(): Boolean {
        return try {
            val key = getOrCreateSecretKey()
            val factory = KeyFactory.getInstance(key.algorithm, KEYSTORE_PROVIDER)
            val keyInfo = factory.getKeySpec(key, KeyInfo::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                keyInfo.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
                keyInfo.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX
            } else {
                keyInfo.isInsideSecureHardware
            }
        } catch (_: Exception) {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
        }
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        if (!keyStore.containsAlias(MASTER_KEY_ALIAS)) {
            val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
            val builder = KeyGenParameterSpec.Builder(
                MASTER_KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setInvalidatedByBiometricEnrollment(true)
            }
            keyGen.init(builder.build())
            return keyGen.generateKey()
        }
        return keyStore.getKey(MASTER_KEY_ALIAS, null) as SecretKey
    }

    fun isKeyInvalidated(): Boolean {
        return try {
            val key = getOrCreateSecretKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            false
        } catch (_: KeyPermanentlyInvalidatedException) {
            true
        } catch (_: Exception) {
            false
        }
    }

    fun resetKeystoreKey() {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        if (keyStore.containsAlias(MASTER_KEY_ALIAS)) {
            keyStore.deleteEntry(MASTER_KEY_ALIAS)
        }
        getOrCreateSecretKey()
    }

    fun setAppSwitcherProtection(activity: Activity?, enabled: Boolean) {
        activity?.runOnUiThread {
            if (enabled) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
        }
    }

    fun authenticate(
        activity: FragmentActivity,
        title: String,
        subtitle: String,
        description: String,
        allowDeviceCredentialFallback: Boolean,
        onResult: (String) -> Unit
    ) {
        activity.runOnUiThread {
            try {
                val executor = ContextCompat.getMainExecutor(activity)
                val promptInfoBuilder = BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle.ifEmpty { "Confirm your identity" })
                    .setDescription(description)

                val authenticators = if (allowDeviceCredentialFallback) {
                    Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL
                } else {
                    promptInfoBuilder.setNegativeButtonText("Cancel")
                    Authenticators.BIOMETRIC_STRONG
                }
                promptInfoBuilder.setAllowedAuthenticators(authenticators)

                val promptInfo = promptInfoBuilder.build()

                val biometricPrompt = BiometricPrompt(activity, executor, object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        isAppLocked = false
                        val json = JSONObject().apply {
                            put("success", true)
                            put("authType", when (result.authenticationType) {
                                BiometricPrompt.AUTHENTICATION_RESULT_TYPE_BIOMETRIC -> "biometric"
                                BiometricPrompt.AUTHENTICATION_RESULT_TYPE_DEVICE_CREDENTIAL -> "device_credential"
                                else -> "unknown"
                            })
                            put("timestamp", System.currentTimeMillis())
                        }
                        onResult(json.toString())
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        val errorType = when (errorCode) {
                            BiometricPrompt.ERROR_USER_CANCELED,
                            BiometricPrompt.ERROR_CANCELED,
                            BiometricPrompt.ERROR_NEGATIVE_BUTTON -> "canceled"
                            BiometricPrompt.ERROR_LOCKOUT -> "lockout"
                            BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "lockout_permanent"
                            BiometricPrompt.ERROR_NO_BIOMETRICS -> "none_enrolled"
                            BiometricPrompt.ERROR_HW_UNAVAILABLE,
                            BiometricPrompt.ERROR_HW_NOT_PRESENT -> "hardware_unavailable"
                            else -> "error"
                        }
                        val json = JSONObject().apply {
                            put("success", false)
                            put("error", errorType)
                            put("code", errorCode)
                            put("message", errString.toString())
                        }
                        onResult(json.toString())
                    }

                    override fun onAuthenticationFailed() {
                        // User presented an unrecognised biometric; system keeps dialog open for retry
                    }
                })

                biometricPrompt.authenticate(promptInfo)
            } catch (e: Exception) {
                val json = JSONObject().apply {
                    put("success", false)
                    put("error", "exception")
                    put("message", e.message ?: "Authentication failed to start")
                }
                onResult(json.toString())
            }
        }
    }

    fun encryptData(plaintext: String): String {
        return try {
            val key = getOrCreateSecretKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
            val json = JSONObject().apply {
                put("iv", Base64.encodeToString(iv, Base64.NO_WRAP))
                put("ciphertext", Base64.encodeToString(ciphertext, Base64.NO_WRAP))
            }
            json.toString()
        } catch (_: KeyPermanentlyInvalidatedException) {
            JSONObject().apply {
                put("error", "biometric_enrollment_changed")
                put("message", "Biometric enrollment changed on device; key invalidated.")
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("error", "encryption_failed")
                put("message", e.message ?: "Encryption failed")
            }.toString()
        }
    }

    fun decryptData(ivBase64: String, ciphertextBase64: String): String {
        return try {
            val key = getOrCreateSecretKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            val iv = Base64.decode(ivBase64, Base64.NO_WRAP)
            val ciphertext = Base64.decode(ciphertextBase64, Base64.NO_WRAP)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_LENGTH, iv))
            val plaintextBytes = cipher.doFinal(ciphertext)
            val json = JSONObject().apply {
                put("success", true)
                put("plaintext", String(plaintextBytes, Charsets.UTF_8))
            }
            json.toString()
        } catch (_: KeyPermanentlyInvalidatedException) {
            JSONObject().apply {
                put("success", false)
                put("error", "biometric_enrollment_changed")
                put("message", "Biometric enrollment changed on device; key invalidated.")
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("success", false)
                put("error", "decryption_failed")
                put("message", e.message ?: "Decryption failed")
            }.toString()
        }
    }
}
