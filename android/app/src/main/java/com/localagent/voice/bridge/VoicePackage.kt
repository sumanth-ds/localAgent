package com.localagent.voice.bridge

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager
import com.localagent.voice.runtime.bridge.RuntimeStatusNativeModule

/**
 * ReactPackage registering voice and runtime native modules with React Native.
 */
class VoicePackage : ReactPackage {
    @Deprecated("Overriding deprecated ReactPackage member in React Native")
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(
            VoiceNativeModule(reactContext),
            ConversationNativeModule(reactContext),
            AssistantRoleNativeModule(reactContext),
            RuntimeStatusNativeModule(reactContext)
        )

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
