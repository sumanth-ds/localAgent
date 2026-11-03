package com.localagent.speech

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

/**
 * React Native package that registers [SpeechCapabilityModule] with the React Native bridge.
 *
 * Add an instance of this class to your `getPackages()` list in [MainApplication] to expose
 * `NativeModules.SpeechCapabilityModule` to JavaScript.
 */
class SpeechCapabilityPackage : ReactPackage {

    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(SpeechCapabilityModule(reactContext))

    @Deprecated("Deprecated in Java", ReplaceWith("emptyList()"))
    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
