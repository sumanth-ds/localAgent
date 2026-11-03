package expo.modules.voiceservice

import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.util.Log

/**
 * Trigger Capability Abstraction (Subsystem 2).
 *
 * Checks actual hardware and Android OS permission/role capabilities rather than
 * blindly assuming that ACTION_ASSIST or power-button interception will be honored.
 */
object VoiceTriggerManager {
    private const val TAG = "VoiceTriggerManager"

    data class TriggerCapability(
        val id: String,
        val name: String,
        val available: Boolean,
        val requiresUserSetup: Boolean,
        val description: String,
        val setupIntentAction: String? = null
    )

    fun getTriggerCapabilities(context: Context): List<TriggerCapability> {
        val list = mutableListOf<TriggerCapability>()

        // 1. In-App Push-to-Talk
        list.add(
            TriggerCapability(
                id = "in_app_ptt",
                name = "In-App Push-to-Talk",
                available = true,
                requiresUserSetup = false,
                description = "Tap the microphone orb inside the application UI."
            )
        )

        // 2. Notification Action
        list.add(
            TriggerCapability(
                id = "notification_action",
                name = "Persistent Notification Action",
                available = true,
                requiresUserSetup = false,
                description = "Tap 'Speak' from the ongoing foreground service notification."
            )
        )

        // 3. Android Assistant Role (Global Assist Gesture / Power Button on some OEMs)
        val isDefaultAssistant = checkIsDefaultAssistant(context)
        list.add(
            TriggerCapability(
                id = "assistant_role",
                name = "Default Digital Assistant",
                available = isDefaultAssistant,
                requiresUserSetup = !isDefaultAssistant,
                description = if (isDefaultAssistant)
                    "Configured as default assistant. Triggered via device assist gesture."
                else
                    "Requires selecting this app in Android 'Default digital assistant app' settings.",
                setupIntentAction = Settings.ACTION_VOICE_INPUT_SETTINGS
            )
        )

        // 4. Quick Settings Tile
        val tileAvailable = isTileServiceRegistered(context)
        list.add(
            TriggerCapability(
                id = "quick_settings_tile",
                name = "Quick Settings Tile",
                available = tileAvailable,
                requiresUserSetup = true,
                description = "Add the Voice Assistant tile to your Quick Settings panel."
            )
        )

        // 5. Hardware Power Button Interception
        // Explicitly realistic: power button long-press is guarded by OEMs (Pixel/Samsung/MIUI).
        // It ONLY works if the OEM routes power button to default assistant AND this app is default assistant.
        list.add(
            TriggerCapability(
                id = "hardware_power_button",
                name = "Power Button Long-Press",
                available = isDefaultAssistant,
                requiresUserSetup = !isDefaultAssistant,
                description = if (isDefaultAssistant)
                    "Dispatched to assistant if device settings route power button to Digital Assistant."
                else
                    "Device routes power button to system menu unless default assistant is enabled.",
                setupIntentAction = Settings.ACTION_VOICE_INPUT_SETTINGS
            )
        )

        return list
    }

    private fun checkIsDefaultAssistant(context: Context): Boolean {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val roleManager = context.getSystemService(Context.ROLE_SERVICE) as? RoleManager
                if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) {
                    return roleManager.isRoleHeld(RoleManager.ROLE_ASSISTANT)
                }
            }

            // Fallback for older APIs or custom OEM skins: check Settings.Secure
            val curAssistant = Settings.Secure.getString(
                context.contentResolver,
                "voice_interaction_service"
            ) ?: Settings.Secure.getString(
                context.contentResolver,
                "assistant"
            )
            return curAssistant != null && curAssistant.contains(context.packageName)
        } catch (e: Exception) {
            Log.w(TAG, "Error checking default assistant role: ${e.message}")
            return false
        }
    }

    private fun isTileServiceRegistered(context: Context): Boolean {
        return try {
            val packageManager = context.packageManager
            val intent = Intent("android.service.quicksettings.action.QS_TILE")
            val resolveInfos = packageManager.queryIntentServices(intent, 0)
            resolveInfos.any { it.serviceInfo?.packageName == context.packageName }
        } catch (e: Exception) {
            false
        }
    }
}
