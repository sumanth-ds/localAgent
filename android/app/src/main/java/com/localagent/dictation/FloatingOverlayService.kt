package com.localagent.dictation

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.*
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ProgressBar
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.*

/**
 * FloatingOverlayService — SYSTEM_ALERT_WINDOW floating microphone bubble.
 *
 * Displays a draggable mic button that reflects [DictationState] in real time.
 * Communicates back to React Native via the event emitter pattern.
 *
 * State → Visual mapping:
 *   IDLE        → Mic icon, no animation
 *   STARTING    → Progress spinner
 *   RECORDING   → Animated red pulse (scale 1.0 ↔ 1.15, 500ms cycle)
 *   PROCESSING  → Fading progress dots
 *   FINALIZING  → Slow pulse
 *   COMMITTING  → Same as finalizing
 *   ERROR       → Red X, shake animation
 *   COMPLETED   → Brief green tick, then fade to IDLE
 */
class FloatingOverlayService private constructor(
    private val context: Context
) {

    companion object {
        private const val TAG = "FloatingOverlay"
        private const val BUBBLE_SIZE_DP = 64
        private const val BUBBLE_MARGIN_DP = 24
        private const val PREFS_NAME = "kyvanta_dictation"
        private const val KEY_AUTO_SHOW = "auto_show_on_input"

        @Volatile
        private var instance: FloatingOverlayService? = null

        fun getInstance(
            context: Context,
            reactContext: ReactApplicationContext? = null
        ): FloatingOverlayService {
            val resolved = instance ?: synchronized(this) {
                instance ?: FloatingOverlayService(context.applicationContext).also {
                    instance = it
                }
            }
            if (reactContext != null) {
                resolved.reactContext = reactContext
            }
            return resolved
        }
    }

    @Volatile
    private var reactContext: ReactApplicationContext? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    private val windowManager: WindowManager =
        context.getSystemService(Context.WINDOW_SERVICE) as WindowManager

    private var overlayRoot: FrameLayout? = null
    private var micButton: ImageView? = null
    private var progressBar: ProgressBar? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    private var isShowing = false
    @Volatile
    private var isInputFieldActive = false
    private val pulseScope = CoroutineScope(Dispatchers.Main + SupervisorJob())

    private val density = context.resources.displayMetrics.density

    // ─── Public API ────────────────────────────────────────────────────────────

    fun isAutoShowEnabled(): Boolean =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_AUTO_SHOW, true)

    fun setAutoShowEnabled(enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_AUTO_SHOW, enabled)
            .apply()
        if (!enabled) {
            hide()
        } else if (isInputFieldActive) {
            show()
        }
    }

    /**
     * Called by AccessibilityService / InputMethodService when an editable text field
     * gains or loses focus. Auto-shows the floating mic only when an input field is active.
     */
    fun onInputFieldFocusChanged(hasEditableFocus: Boolean) {
        isInputFieldActive = hasEditableFocus
        if (!isAutoShowEnabled()) return

        if (hasEditableFocus) {
            show()
        } else {
            val state = DictationSessionManager.getInstance(context) {}.getCurrentState()
            if (!state.isActive() && state != DictationState.STARTING) {
                hide()
            }
        }
    }

    fun show() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { show() }
            return
        }
        if (isShowing) return
        if (!Settings.canDrawOverlays(context)) {
            Log.w(TAG, "SYSTEM_ALERT_WINDOW permission not granted — cannot show overlay")
            return
        }
        buildOverlayView()
        isShowing = true
        Log.i(TAG, "Floating overlay shown")
    }

    fun hide() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { hide() }
            return
        }
        if (!isShowing) return
        pulseScope.coroutineContext.cancelChildren()
        overlayRoot?.let {
            runCatching { windowManager.removeView(it) }
        }
        overlayRoot = null
        micButton = null
        progressBar = null
        isShowing = false
        Log.i(TAG, "Floating overlay hidden")
    }

    fun updateState(state: DictationState) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { updateState(state) }
            return
        }
        if (state == DictationState.IDLE && isAutoShowEnabled() && !isInputFieldActive) {
            hide()
            return
        }
        if (!isShowing) return
        pulseScope.coroutineContext.cancelChildren()

        when (state) {
            DictationState.IDLE -> showIdle()
            DictationState.STARTING -> showStarting()
            DictationState.RECORDING -> showRecording()
            DictationState.PROCESSING -> showProcessing()
            DictationState.FINALIZING, DictationState.COMMITTING -> showFinalizing()
            DictationState.COMPLETED -> showCompleted()
            DictationState.ERROR -> showError()
        }
    }

    // ─── View construction ────────────────────────────────────────────────────

    @SuppressLint("ClickableViewAccessibility")
    private fun buildOverlayView() {
        val sizePx = (BUBBLE_SIZE_DP * density).toInt()
        val marginPx = (BUBBLE_MARGIN_DP * density).toInt()

        val params = WindowManager.LayoutParams(
            sizePx, sizePx,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).also {
            it.gravity = Gravity.TOP or Gravity.END
            it.x = marginPx
            it.y = marginPx * 6 // Start near top-right
        }
        layoutParams = params

        val root = FrameLayout(context)
        overlayRoot = root

        // Mic button
        val mic = ImageView(context).apply {
            setImageResource(android.R.drawable.ic_btn_speak_now)
            setBackgroundResource(android.R.drawable.btn_default)
            contentDescription = "Kyvanta dictation"
        }
        micButton = mic
        root.addView(mic, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        // Progress indicator (shown during STARTING/PROCESSING)
        val progress = ProgressBar(context).apply {
            isIndeterminate = true
            visibility = android.view.View.GONE
        }
        progressBar = progress
        root.addView(progress, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        // Drag handling
        var initialX = 0; var initialY = 0
        var touchX = 0f; var touchY = 0f
        var isDragging = false

        root.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x; initialY = params.y
                    touchX = event.rawX; touchY = event.rawY
                    isDragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) isDragging = true
                    if (isDragging) {
                        params.x = initialX - dx  // END gravity: subtract for rightward drag
                        params.y = initialY + dy
                        runCatching { windowManager.updateViewLayout(root, params) }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!isDragging) {
                        onBubbleTapped()
                    }
                    true
                }
                else -> false
            }
        }

        windowManager.addView(root, params)
        showIdle()
    }

    private fun onBubbleTapped() {
        val mgr = DictationSessionManager.getInstance(context) { event ->
            updateState(event.state)
            emitEventToRN(event)
        }
        when (mgr.getCurrentState()) {
            DictationState.IDLE, DictationState.ERROR -> {
                // Start service then session
                val intent = android.content.Intent(context, DictationForegroundService::class.java).apply {
                    action = DictationForegroundService.ACTION_START
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
                mgr.startDictation()
            }
            DictationState.RECORDING, DictationState.PROCESSING -> {
                mgr.stopDictation()
            }
            else -> { /* ignore taps during STARTING, FINALIZING, COMMITTING, COMPLETED */ }
        }
    }

    // ─── State visuals ────────────────────────────────────────────────────────

    private fun showIdle() {
        micButton?.apply {
            clearAnimation()
            alpha = 1f
            scaleX = 1f; scaleY = 1f
            setColorFilter(null)
        }
        progressBar?.visibility = android.view.View.GONE
    }

    private fun showStarting() {
        micButton?.alpha = 0.5f
        progressBar?.visibility = android.view.View.VISIBLE
    }

    private fun showRecording() {
        progressBar?.visibility = android.view.View.GONE
        micButton?.apply {
            clearAnimation()
            alpha = 1f
        }
        // Red pulse animation
        pulseScope.launch {
            var expanding = true
            while (isActive) {
                micButton?.animate()
                    ?.scaleX(if (expanding) 1.15f else 1.0f)
                    ?.scaleY(if (expanding) 1.15f else 1.0f)
                    ?.setDuration(500)
                    ?.start()
                expanding = !expanding
                delay(500)
            }
        }
    }

    private fun showProcessing() {
        progressBar?.visibility = android.view.View.VISIBLE
        pulseScope.launch {
            while (isActive) {
                micButton?.animate()?.alpha(0.6f)?.setDuration(400)?.start()
                delay(400)
                micButton?.animate()?.alpha(1f)?.setDuration(400)?.start()
                delay(400)
            }
        }
    }

    private fun showFinalizing() {
        pulseScope.launch {
            micButton?.animate()?.scaleX(0.9f)?.scaleY(0.9f)?.setDuration(300)?.start()
        }
    }

    private fun showCompleted() {
        micButton?.apply {
            clearAnimation()
            scaleX = 1f; scaleY = 1f
            alpha = 1f
        }
        pulseScope.launch {
            delay(1500)
            showIdle()
        }
    }

    private fun showError() {
        micButton?.apply {
            clearAnimation()
            alpha = 1f
            scaleX = 1f; scaleY = 1f
        }
        pulseScope.launch {
            repeat(3) {
                micButton?.animate()?.translationX(10f)?.setDuration(80)?.start()
                delay(80)
                micButton?.animate()?.translationX(-10f)?.setDuration(80)?.start()
                delay(80)
            }
            micButton?.animate()?.translationX(0f)?.setDuration(80)?.start()
        }
    }

    private fun emitEventToRN(event: DictationEvent) {
        val rc = reactContext ?: return
        if (!rc.hasActiveReactInstance()) return
        try {
            val params = com.facebook.react.bridge.Arguments.createMap().apply {
                putString("state", event.state.name)
                putString("provisional", event.provisional)
                putString("committed", event.committed)
                event.errorCode?.let { putString("errorCode", it) }
                event.errorMessage?.let { putString("errorMessage", it) }
            }
            rc.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                ?.emit("kyvanta:dictation:stateChange", params)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to emit event to RN", e)
        }
    }
}
