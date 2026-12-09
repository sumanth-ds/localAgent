package com.localagent.voice.bridge

import android.app.Activity
import android.content.Intent
import android.provider.Settings
import com.facebook.react.bridge.*
import com.localagent.voice.assistant.AssistantRoleManager

/**
 * Turbo / Native Module exposing Assistant Role management to React Native.
 */
class AssistantRoleNativeModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "AssistantRoleModule"
    }

    override fun getName(): String = NAME

    private val roleManager by lazy { AssistantRoleManager(reactContext) }

    @ReactMethod
    fun isAssistantRoleAvailable(promise: Promise) {
        try {
            promise.resolve(roleManager.isAssistantRoleAvailable())
        } catch (e: Exception) {
            promise.reject("ROLE_CHECK_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun isAssistantRoleHeld(promise: Promise) {
        try {
            promise.resolve(roleManager.isAssistantRoleHeld())
        } catch (e: Exception) {
            promise.reject("ROLE_HELD_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestAssistantRole(promise: Promise) {
        try {
            val activity: Activity? = reactApplicationContext.currentActivity
            val intent = roleManager.createRequestRoleIntent()
            if (intent != null) {
                if (activity != null) {
                    activity.startActivity(intent)
                    promise.resolve(true)
                } else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    reactApplicationContext.startActivity(intent)
                    promise.resolve(true)
                }
            } else {
                promise.resolve(false)
            }
        } catch (e: Exception) {
            promise.reject("REQUEST_ROLE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openAssistantSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_SETTINGS_ERROR", e.message, e)
        }
    }
}
