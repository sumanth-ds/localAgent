package expo.modules.voiceservice

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoVoiceServiceModule : Module() {
    private var isMuted = false

    override fun definition() = ModuleDefinition {
        Name("ExpoVoiceService")

        Events("onWakeWordDetected", "onAudioAmplitude", "onSpeechEndpoint")

        AsyncFunction("startWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
            true
        }

        AsyncFunction("stopWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            context.stopService(serviceIntent)
            true
        }

        AsyncFunction("startVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
            true
        }

        AsyncFunction("stopVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            context.stopService(serviceIntent)
            true
        }

        Function("setMuted") { muted: Boolean ->
            isMuted = muted
        }

        Function("getAudioMetrics") {
            mapOf(
                "rms" to if (isMuted) 0.0 else 0.42,
                "peak" to if (isMuted) 0.0 else 0.78,
                "isMuted" to isMuted
            )
        }
    }
}
