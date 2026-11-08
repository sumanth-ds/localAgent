package com.localagent.voice.assistant

import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.util.Log

/**
 * Manages Android Assistant role eligibility, current status, and user-initiated role selection.
 */
class AssistantRoleManager(private val context: Context) {

    companion object {
        private const val TAG = "AssistantRoleManager"
    }

    fun isAssistantRoleAvailable(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = context.getSystemService(RoleManager::class.java)
            val available = roleManager?.isRoleAvailable(RoleManager.ROLE_ASSISTANT) == true
            Log.d(TAG, "RoleManager.ROLE_ASSISTANT available: $available")
            return available
        }
        return true
    }

    fun isAssistantRoleHeld(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = context.getSystemService(RoleManager::class.java)
            val held = roleManager?.isRoleHeld(RoleManager.ROLE_ASSISTANT) == true
            Log.d(TAG, "RoleManager.ROLE_ASSISTANT held: $held")
            return held
        }

        val defaultAssistant = Settings.Secure.getString(
            context.contentResolver,
            "voice_interaction_service"
        )
        val held = defaultAssistant?.contains(context.packageName) == true
        Log.d(TAG, "Legacy voice_interaction_service held: $held ($defaultAssistant)")
        return held
    }

    fun createRequestRoleIntent(): Intent? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = context.getSystemService(RoleManager::class.java)
            if (roleManager?.isRoleAvailable(RoleManager.ROLE_ASSISTANT) == true) {
                return roleManager.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT)
            }
        }

        // Fallback to voice input settings page
        return Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)
    }
}
