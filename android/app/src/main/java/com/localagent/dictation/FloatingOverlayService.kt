package com.localagent.dictation

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.SweepGradient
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
import com.localagent.R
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
        private const val KEY_ALWAYS_SHOW = "always_show_floating_mic"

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
    private var orbView: KyvantaOrbRingView? = null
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

    fun isAlwaysShowEnabled(): Boolean =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_ALWAYS_SHOW, false)

    fun setAlwaysShowEnabled(enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ALWAYS_SHOW, enabled)
            .apply()
        if (enabled) {
            show()
        } else if (!isInputFieldActive) {
            val state = DictationSessionManager.getInstance(context) {}.getCurrentState()
            if (!state.isActive() && state != DictationState.STARTING) {
                hide()
            }
        }
    }

    /**
     * Called by AccessibilityService / InputMethodService when an editable text field
     * gains or loses focus. Auto-shows the floating mic only when an input field is active.
     */
    fun onInputFieldFocusChanged(hasEditableFocus: Boolean) {
        isInputFieldActive = hasEditableFocus
        if (isAlwaysShowEnabled()) {
            show()
            return
        }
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
        orbView = null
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

        val root = FrameLayout(context).apply {
            elevation = 10f * density
            setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        }
        overlayRoot = root

        // Glowing cyan-purple-blue orb ring matching Kyvanta's icon
        val orb = KyvantaOrbRingView(context, density)
        orbView = orb
        root.addView(orb, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        val padPx = (18 * density).toInt()
        // Crisp white outlined mic vector (kept distinct from the Global Assistant orb)
        val mic = ImageView(context).apply {
            setImageResource(R.drawable.ic_kyvanta_mic)
            setColorFilter(Color.WHITE)
            setPadding(padPx, padPx, padPx, padPx)
            scaleType = ImageView.ScaleType.FIT_CENTER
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

        val screenWidth = context.resources.displayMetrics.widthPixels
        val screenHeight = context.resources.displayMetrics.heightPixels
        val touchSlop = ViewConfiguration.get(context).scaledTouchSlop

        // Drag + tap (dictation) + long-press (Global Assistant) handling
        var initialX = 0; var initialY = 0
        var touchX = 0f; var touchY = 0f
        var isDragging = false
        var longPressTriggered = false
        val longPressRunnable = Runnable {
            if (!isDragging) {
                longPressTriggered = true
                onBubbleLongPressed()
            }
        }

        root.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x; initialY = params.y
                    touchX = event.rawX; touchY = event.rawY
                    isDragging = false
                    longPressTriggered = false
                    mainHandler.postDelayed(longPressRunnable, 550L)
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (!isDragging && Math.hypot(dx.toDouble(), dy.toDouble()) > touchSlop) {
                        isDragging = true
                        mainHandler.removeCallbacks(longPressRunnable)
                    }
                    if (isDragging) {
                        params.x = (initialX - dx).coerceIn(0, screenWidth - sizePx)
                        params.y = (initialY + dy).coerceIn(marginPx, screenHeight - sizePx - marginPx)
                        runCatching { windowManager.updateViewLayout(root, params) }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    mainHandler.removeCallbacks(longPressRunnable)
                    if (!isDragging && !longPressTriggered) {
                        onBubbleTapped()
                    } else if (isDragging) {
                        // Snap to nearest horizontal edge
                        val mid = (screenWidth - sizePx) / 2
                        params.x = if (params.x < mid) marginPx else (screenWidth - sizePx - marginPx)
                        runCatching { windowManager.updateViewLayout(root, params) }
                    }
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    mainHandler.removeCallbacks(longPressRunnable)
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
                // Launch invisible foreground trampoline Activity so Android 14+ grants
                // FOREGROUND_SERVICE_MICROPHONE & AudioRecord eligibility when triggered
                // from an overlay over another app.
                val launchIntent = android.content.Intent(
                    context,
                    DictationMicLauncherActivity::class.java
                ).apply {
                    addFlags(
                        android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                            android.content.Intent.FLAG_ACTIVITY_NO_ANIMATION
                    )
                }
                runCatching {
                    context.startActivity(launchIntent)
                }.onFailure { e ->
                    Log.e(TAG, "Failed to launch DictationMicLauncherActivity: ${e.message}")
                    updateState(DictationState.ERROR)
                }
            }
            DictationState.STARTING, DictationState.RECORDING, DictationState.PROCESSING -> {
                mgr.stopDictation()
            }
            else -> { /* ignore taps during STARTING, FINALIZING, COMMITTING, COMPLETED */ }
        }
    }

    private fun onBubbleLongPressed() {
        Log.i(TAG, "Bubble long-pressed — starting headless Global Assistant (no app redirect)")
        val launchIntent = android.content.Intent(
            context,
            DictationMicLauncherActivity::class.java
        ).apply {
            putExtra(DictationMicLauncherActivity.EXTRA_MODE, DictationMicLauncherActivity.MODE_ASSISTANT)
            addFlags(
                android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                    android.content.Intent.FLAG_ACTIVITY_NO_ANIMATION
            )
        }
        runCatching {
            context.startActivity(launchIntent)
        }.onFailure { e ->
            Log.e(TAG, "Failed to launch headless Global Assistant: ${e.message}")
            updateState(DictationState.ERROR)
        }
    }

    // ─── State visuals ────────────────────────────────────────────────────────

    private fun showIdle() {
        orbView?.apply {
            clearAnimation()
            scaleX = 1f; scaleY = 1f
            setMode(KyvantaOrbRingView.Mode.IDLE)
        }
        micButton?.apply {
            clearAnimation()
            alpha = 1f
            scaleX = 1f; scaleY = 1f
            translationX = 0f
            clearColorFilter()
        }
        progressBar?.visibility = android.view.View.GONE
        // Subtle ambient breathing animation so the orb feels alive even in IDLE
        pulseScope.launch {
            var expanding = true
            while (isActive) {
                val targetScale = if (expanding) 1.04f else 0.96f
                orbView?.animate()?.scaleX(targetScale)?.scaleY(targetScale)?.setDuration(1300)?.start()
                expanding = !expanding
                delay(1300)
            }
        }
    }

    private fun showStarting() {
        orbView?.setMode(KyvantaOrbRingView.Mode.PROCESSING)
        micButton?.alpha = 0.6f
        progressBar?.visibility = android.view.View.VISIBLE
    }

    private fun showRecording() {
        orbView?.setMode(KyvantaOrbRingView.Mode.RECORDING)
        progressBar?.visibility = android.view.View.GONE
        micButton?.apply {
            clearAnimation()
            alpha = 1f
            clearColorFilter()
        }
        // Pulse child views (not overlayRoot) so scaling never clips or stalls on WindowManager
        pulseScope.launch {
            var expanding = true
            while (isActive) {
                val targetScale = if (expanding) 1.12f else 0.94f
                orbView?.animate()?.scaleX(targetScale)?.scaleY(targetScale)?.setDuration(420)?.start()
                micButton?.animate()?.scaleX(targetScale)?.scaleY(targetScale)?.setDuration(420)?.start()
                expanding = !expanding
                delay(420)
            }
        }
    }

    private fun showProcessing() {
        orbView?.setMode(KyvantaOrbRingView.Mode.PROCESSING)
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
        orbView?.setMode(KyvantaOrbRingView.Mode.PROCESSING)
        pulseScope.launch {
            micButton?.animate()?.scaleX(0.9f)?.scaleY(0.9f)?.setDuration(300)?.start()
        }
    }

    private fun showCompleted() {
        orbView?.apply {
            clearAnimation()
            scaleX = 1f; scaleY = 1f
            setMode(KyvantaOrbRingView.Mode.COMPLETED)
        }
        progressBar?.visibility = android.view.View.GONE
        micButton?.apply {
            clearAnimation()
            scaleX = 1f; scaleY = 1f
            alpha = 1f
        }
        pulseScope.launch {
            delay(1500)
            if (isAutoShowEnabled() && !isInputFieldActive) {
                hide()
            } else {
                showIdle()
            }
        }
    }

    private fun showError() {
        orbView?.apply {
            clearAnimation()
            scaleX = 1f; scaleY = 1f
            setMode(KyvantaOrbRingView.Mode.ERROR)
        }
        progressBar?.visibility = android.view.View.GONE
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

/**
 * Custom View rendering Kyvanta's glowing cyan-purple-blue orb ring around the mic icon.
 */
internal class KyvantaOrbRingView(
    context: Context,
    private val density: Float
) : View(context) {

    enum class Mode { IDLE, RECORDING, PROCESSING, COMPLETED, ERROR }

    private var mode: Mode = Mode.IDLE

    private val corePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0xE61B1642.toInt()
    }

    private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 5f * density
        maskFilter = BlurMaskFilter(5f * density, BlurMaskFilter.Blur.NORMAL)
    }

    private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 3.2f * density
    }

    private val innerBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1f * density
        color = 0x33FFFFFF
    }

    fun setMode(newMode: Mode) {
        if (mode != newMode) {
            mode = newMode
            invalidate()
        }
    }

    private var rotationAngle = 0f

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        val outerRadius = (minOf(width, height) / 2f) - (8f * density)
        if (outerRadius <= 0f) return

        val step = when (mode) {
            Mode.IDLE -> 1.8f
            Mode.RECORDING, Mode.PROCESSING -> 6f
            else -> 0f
        }
        if (step > 0f) {
            rotationAngle = (rotationAngle + step) % 360f
            postInvalidateOnAnimation()
        }

        val colors = when (mode) {
            Mode.IDLE -> intArrayOf(0xFF9333EA.toInt(), 0xFF38BDF8.toInt(), 0xFF3B82F6.toInt(), 0xFF9333EA.toInt())
            Mode.RECORDING -> intArrayOf(0xFFEF4444.toInt(), 0xFFF97316.toInt(), 0xFFFB7185.toInt(), 0xFFEF4444.toInt())
            Mode.PROCESSING -> intArrayOf(0xFF38BDF8.toInt(), 0xFF818CF8.toInt(), 0xFFC084FC.toInt(), 0xFF38BDF8.toInt())
            Mode.COMPLETED -> intArrayOf(0xFF10B981.toInt(), 0xFF34D399.toInt(), 0xFF10B981.toInt(), 0xFF10B981.toInt())
            Mode.ERROR -> intArrayOf(0xFFDC2626.toInt(), 0xFFF87171.toInt(), 0xFFDC2626.toInt(), 0xFFDC2626.toInt())
        }

        val sweep = SweepGradient(cx, cy, colors, null).apply {
            val matrix = Matrix()
            matrix.setRotate(-135f + rotationAngle, cx, cy)
            setLocalMatrix(matrix)
        }

        corePaint.color = when (mode) {
            Mode.RECORDING -> 0xEB3B0D14.toInt()
            else -> 0xEB1B1642.toInt()
        }

        // Draw dark indigo core
        canvas.drawCircle(cx, cy, outerRadius - (1.5f * density), corePaint)
        canvas.drawCircle(cx, cy, outerRadius - (5f * density), innerBorderPaint)

        // Draw glowing outer gradient ring
        glowPaint.shader = sweep
        ringPaint.shader = sweep
        canvas.drawCircle(cx, cy, outerRadius, glowPaint)
        canvas.drawCircle(cx, cy, outerRadius, ringPaint)
    }
}
