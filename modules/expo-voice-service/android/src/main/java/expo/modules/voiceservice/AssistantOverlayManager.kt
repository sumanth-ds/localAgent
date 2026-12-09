package expo.modules.voiceservice

import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.WindowManager

/**
 * Native WindowManager owner for Kyvanta's persistent floating icon.
 *
 * Strictly owns attaching, detaching, dragging, and visual state of the floating window.
 * Does NOT own SpeechRecognizer, TextToSpeech, microphone capture, or task execution.
 */
object AssistantOverlayManager {
    private const val TAG = "AssistantOverlay"
    private val mainHandler = Handler(Looper.getMainLooper())
    private var windowManager: WindowManager? = null
    private var floatingView: FloatingAgentView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var currentState: String = "IDLE"

    @Volatile
    var isShowing: Boolean = false
        private set

    fun bindHostActivity(@Suppress("UNUSED_PARAMETER") activity: android.app.Activity) {
        // Host activity binding retained for lifecycle compatibility; overlay uses TYPE_APPLICATION_OVERLAY.
    }

    fun unbindHostActivity(@Suppress("UNUSED_PARAMETER") activity: android.app.Activity) {
        // No-op: floating icon persists independently of Activity recreation.
    }

    fun show(context: Context) {
        mainHandler.post {
            if (!OverlayPermissionManager.canDrawOverlays(context)) {
                Log.w(TAG, "SYSTEM_ALERT_WINDOW not granted; cannot attach floating icon")
                OverlayPermissionManager.isOverlayVisible = false
                ExpoVoiceServiceModule.dispatchOverlayAction("permission_missing", mapOf("permission" to "SYSTEM_ALERT_WINDOW"))
                return@post
            }

            // GlobalAssistantOverlayService owns the single circular orb overlay.
            // Avoid attaching a duplicate purple 'K' FloatingAgentView window.
            OverlayPermissionManager.isOverlayVisible = true
            isShowing = true
        }
    }

    private fun attachLegacyOrb(context: Context) {
        mainHandler.post {
            if (isShowing && floatingView != null) {
                floatingView?.updateVisualState(currentState)
                return@post
            }

            try {
                val appContext = context.applicationContext
                val wm = appContext.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return@post
                windowManager = wm

                val density = appContext.resources.displayMetrics.density
                val screenWidth = appContext.resources.displayMetrics.widthPixels
                val params = WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    } else {
                        @Suppress("DEPRECATION")
                        WindowManager.LayoutParams.TYPE_PHONE
                    },
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                    PixelFormat.TRANSLUCENT
                ).apply {
                    gravity = Gravity.TOP or Gravity.START
                    x = screenWidth - (76 * density).toInt()
                    y = (180 * density).toInt()
                }
                layoutParams = params

                val view = FloatingAgentView(
                    context = appContext,
                    onTap = {
                        ExpoVoiceServiceModule.dispatchOverlayAction(
                            "tap",
                            mapOf(
                                "overlayVisible" to OverlayPermissionManager.isOverlayVisible,
                                "state" to currentState
                            )
                        )
                    },
                    onLongPress = {
                        ExpoVoiceServiceModule.dispatchOverlayAction(
                            "long_press",
                            mapOf("state" to currentState)
                        )
                    },
                    onDragMove = { dx, dy ->
                        val p = layoutParams ?: return@FloatingAgentView
                        p.x += dx
                        p.y += dy
                        try {
                            windowManager?.updateViewLayout(floatingView, p)
                        } catch (_: Exception) {}
                    },
                    onDragEnd = {
                        val p = layoutParams ?: return@FloatingAgentView
                        val mid = screenWidth / 2
                        val margin = (16 * density).toInt()
                        p.x = if (p.x < mid) margin else screenWidth - (72 * density).toInt()
                        try {
                            windowManager?.updateViewLayout(floatingView, p)
                        } catch (_: Exception) {}
                        ExpoVoiceServiceModule.dispatchOverlayAction("drag", mapOf("x" to p.x, "y" to p.y))
                    }
                )
                view.updateVisualState(currentState)

                wm.addView(view, params)
                floatingView = view
                isShowing = true
                OverlayPermissionManager.isOverlayVisible = true
                ExpoVoiceServiceModule.dispatchOverlayAction("shown", mapOf("state" to currentState))
            } catch (e: Exception) {
                Log.e(TAG, "Failed to attach floating overlay", e)
                isShowing = false
                OverlayPermissionManager.isOverlayVisible = false
            }
        }
    }

    fun updateState(state: String) {
        currentState = state.uppercase()
        mainHandler.post {
            floatingView?.updateVisualState(currentState)
        }
    }

    fun displayAndSpeakResponse(@Suppress("UNUSED_PARAMETER") context: Context, @Suppress("UNUSED_PARAMETER") response: String) {
        // TTS playback is exclusively owned by AudioSessionCoordinator + LocalTTSEngine.
        // Overlay updates its visual state back to IDLE/PROGRESS via updateState.
        updateState("IDLE")
    }

    fun dismiss(@Suppress("UNUSED_PARAMETER") context: Context? = null) {
        mainHandler.post {
            val view = floatingView
            if (view != null) {
                try {
                    windowManager?.removeViewImmediate(view)
                } catch (_: Exception) {}
            }
            floatingView = null
            layoutParams = null
            isShowing = false
            OverlayPermissionManager.isOverlayVisible = false
            ExpoVoiceServiceModule.dispatchOverlayAction("hidden", emptyMap())
        }
    }
}
