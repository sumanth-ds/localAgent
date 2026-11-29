package com.localagent.dictation

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.*
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import com.localagent.R
import kotlinx.coroutines.*

/**
 * GlobalAssistantOverlayService — dedicated floating Global Voice Assistant orb.
 *
 * Separate from the Dictation Mic ([FloatingOverlayService]):
 *   - Uses the glowing infinity-wave orb icon (`kvoice_orb_icon`), clipped cleanly to a circle
 *     so it blends seamlessly into any app UI.
 *   - Single tap activates the headless Global Voice Assistant ([GlobalAssistantController])
 *     WITHOUT redirecting to the app and WITHOUT any transcription UI.
 *   - Animates all states (IDLE ambient breathing + slow rotation, RECORDING pulse,
 *     PROCESSING fast spin, COMPLETED emerald glow, ERROR shake).
 */
class GlobalAssistantOverlayService private constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "GlobalAssistantOverlay"
        private const val ORB_SIZE_DP = 62
        private const val MARGIN_DP = 20
        private const val IDLE_COLLAPSE_DELAY_MS = 4500L

        @Volatile
        private var instance: GlobalAssistantOverlayService? = null

        fun getInstance(context: Context): GlobalAssistantOverlayService {
            return instance ?: synchronized(this) {
                instance ?: GlobalAssistantOverlayService(context.applicationContext).also {
                    instance = it
                }
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val density = context.resources.displayMetrics.density

    private var overlayRoot: FrameLayout? = null
    private var orbRing: KyvantaOrbRingView? = null
    private var orbImage: ImageView? = null
    private var edgeHandle: View? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var isShowing = false
    private var isCollapsed = false
    private var snappedToRight = true
    private var currentState: DictationState = DictationState.IDLE
    private var collapseAnimator: ValueAnimator? = null
    private var collapseJob: Job? = null
    private val animScope = CoroutineScope(Dispatchers.Main + SupervisorJob())

    fun show() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { show() }
            return
        }
        val orbEnabled = context.getSharedPreferences("kyvanta_dictation", 0)
            .getBoolean("global_orb_enabled", true)
        if (!orbEnabled) {
            Log.i(TAG, "Global Assistant orb disabled in settings — skipping show()")
            return
        }
        if (isShowing) return
        if (!Settings.canDrawOverlays(context)) {
            Log.w(TAG, "SYSTEM_ALERT_WINDOW not granted — cannot show Global Assistant orb")
            return
        }
        buildOrbView()
        isShowing = true
        Log.i(TAG, "Global Assistant orb shown")
    }

    fun hide() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { hide() }
            return
        }
        if (!isShowing) return
        collapseJob?.cancel()
        collapseAnimator?.cancel()
        animScope.coroutineContext.cancelChildren()
        overlayRoot?.let { runCatching { windowManager.removeView(it) } }
        overlayRoot = null
        orbRing = null
        orbImage = null
        edgeHandle = null
        layoutParams = null
        isCollapsed = false
        isShowing = false
    }

    fun updateState(state: DictationState) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { updateState(state) }
            return
        }
        if (!isShowing) return
        currentState = state
        animScope.coroutineContext.cancelChildren()
        if (state != DictationState.IDLE && isCollapsed) {
            expandFromEdge()
        }
        when (state) {
            DictationState.IDLE -> showIdle()
            DictationState.STARTING, DictationState.PROCESSING,
            DictationState.FINALIZING, DictationState.COMMITTING -> {
                collapseJob?.cancel()
                showProcessing()
            }
            DictationState.RECORDING -> {
                collapseJob?.cancel()
                showRecording()
            }
            DictationState.COMPLETED -> {
                collapseJob?.cancel()
                showCompleted()
            }
            DictationState.ERROR -> {
                collapseJob?.cancel()
                showError()
            }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun buildOrbView() {
        val sizePx = (ORB_SIZE_DP * density).toInt()
        val marginPx = (MARGIN_DP * density).toInt()
        val screenWidth = context.resources.displayMetrics.widthPixels
        val screenHeight = context.resources.displayMetrics.heightPixels
        val touchSlop = ViewConfiguration.get(context).scaledTouchSlop

        val params = WindowManager.LayoutParams(
            sizePx, sizePx,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).also {
            it.gravity = Gravity.TOP or Gravity.END
            it.x = marginPx
            it.y = (screenHeight * 0.35f).toInt()
        }
        layoutParams = params
        snappedToRight = true
        isCollapsed = false

        val root = FrameLayout(context).apply {
            setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        }
        overlayRoot = root

        val ring = KyvantaOrbRingView(context, density)
        orbRing = ring
        root.addView(ring, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        val padPx = (7 * density).toInt()
        val img = ImageView(context).apply {
            setImageResource(R.drawable.kvoice_orb_icon)
            setPadding(padPx, padPx, padPx, padPx)
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "Kyvanta Global Voice Assistant"
        }
        orbImage = img
        root.addView(img, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        val handleWidthPx = (5 * density).toInt()
        val handleHeightPx = (34 * density).toInt()
        val handle = View(context).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 99f * density
                setColor(Color.parseColor("#CC38BDF8"))
            }
            visibility = View.GONE
        }
        edgeHandle = handle
        root.addView(handle, FrameLayout.LayoutParams(handleWidthPx, handleHeightPx).apply {
            gravity = Gravity.CENTER_VERTICAL or Gravity.START
            marginStart = (4 * density).toInt()
        })

        var initialX = 0; var initialY = 0
        var touchX = 0f; var touchY = 0f
        var isDragging = false
        val pullThresholdPx = (16 * density).toInt()

        root.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    collapseJob?.cancel()
                    initialX = params.x; initialY = params.y
                    touchX = event.rawX; touchY = event.rawY
                    isDragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (!isDragging && Math.hypot(dx.toDouble(), dy.toDouble()) > touchSlop) {
                        isDragging = true
                    }
                    if (isDragging) {
                        if (isCollapsed) {
                            val pulledInward = (snappedToRight && dx < -pullThresholdPx) ||
                                (!snappedToRight && dx > pullThresholdPx)
                            if (pulledInward) {
                                expandFromEdge()
                                initialX = params.x
                                touchX = event.rawX
                            }
                        } else {
                            val minDragX = -(sizePx * 0.65f).toInt()
                            val maxDragX = screenWidth - (sizePx * 0.35f).toInt()
                            params.x = (initialX - dx).coerceIn(minDragX, maxDragX)
                            params.y = (initialY + dy).coerceIn(marginPx, screenHeight - sizePx - marginPx)
                            runCatching { windowManager.updateViewLayout(root, params) }
                        }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (isCollapsed) {
                        expandFromEdge()
                    } else if (!isDragging) {
                        onOrbTapped()
                    } else {
                        val pushedToRightEdge = params.x < (marginPx / 3)
                        val pushedToLeftEdge = params.x > (screenWidth - sizePx - (marginPx / 3))
                        if (pushedToRightEdge) {
                            snappedToRight = true
                            collapseToEdge()
                        } else if (pushedToLeftEdge) {
                            snappedToRight = false
                            collapseToEdge()
                        } else {
                            val mid = (screenWidth - sizePx) / 2
                            snappedToRight = params.x < mid
                            val targetX = if (snappedToRight) marginPx else (screenWidth - sizePx - marginPx)
                            animateX(targetX)
                            scheduleIdleCollapse()
                        }
                    }
                    true
                }
                else -> false
            }
        }

        windowManager.addView(root, params)
        showIdle()
    }

    private fun onOrbTapped() {
        val assistant = GlobalAssistantController.getInstance(context)
        if (assistant.isRunning()) {
            assistant.stopAssistantSession()
            return
        }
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
        runCatching { context.startActivity(launchIntent) }
            .onFailure { e ->
                Log.e(TAG, "Failed to start Global Assistant: ${e.message}")
                updateState(DictationState.ERROR)
            }
    }

    private fun showIdle() {
        orbRing?.apply {
            clearAnimation()
            scaleX = 1f; scaleY = 1f
            setMode(KyvantaOrbRingView.Mode.IDLE)
        }
        orbImage?.apply {
            clearAnimation()
            alpha = if (isCollapsed) 0.55f else 1f
            scaleX = 1f; scaleY = 1f; translationX = 0f
        }
        scheduleIdleCollapse()
        animScope.launch {
            var expand = true
            while (isActive) {
                val s = if (expand) 1.04f else 0.96f
                orbRing?.animate()?.scaleX(s)?.scaleY(s)?.setDuration(1300)?.start()
                orbImage?.animate()?.scaleX(s)?.scaleY(s)?.setDuration(1300)?.start()
                expand = !expand
                delay(1300)
            }
        }
    }

    private fun scheduleIdleCollapse() {
        collapseJob?.cancel()
        if (!isShowing || isCollapsed || currentState != DictationState.IDLE) return
        collapseJob = animScope.launch {
            delay(IDLE_COLLAPSE_DELAY_MS)
            if (isShowing && !isCollapsed && currentState == DictationState.IDLE) {
                collapseToEdge()
            }
        }
    }

    private fun collapseToEdge() {
        val params = layoutParams ?: return
        val sizePx = (ORB_SIZE_DP * density).toInt()
        val screenWidth = context.resources.displayMetrics.widthPixels
        isCollapsed = true
        collapseJob?.cancel()

        val targetX = if (snappedToRight) {
            -(sizePx * 0.65f).toInt()
        } else {
            screenWidth - (sizePx * 0.35f).toInt()
        }
        edgeHandle?.let { handle ->
            (handle.layoutParams as? FrameLayout.LayoutParams)?.apply {
                gravity = Gravity.CENTER_VERTICAL or if (snappedToRight) Gravity.START else Gravity.END
                if (snappedToRight) {
                    marginStart = (4 * density).toInt()
                    marginEnd = 0
                } else {
                    marginStart = 0
                    marginEnd = (4 * density).toInt()
                }
            }
            handle.visibility = View.VISIBLE
        }
        orbImage?.animate()?.alpha(0.55f)?.setDuration(180)?.start()
        orbRing?.animate()?.alpha(0.35f)?.setDuration(180)?.start()
        animateX(targetX)
    }

    private fun expandFromEdge() {
        val sizePx = (ORB_SIZE_DP * density).toInt()
        val marginPx = (MARGIN_DP * density).toInt()
        val screenWidth = context.resources.displayMetrics.widthPixels
        isCollapsed = false
        edgeHandle?.visibility = View.GONE
        orbImage?.animate()?.alpha(1f)?.setDuration(180)?.start()
        orbRing?.animate()?.alpha(1f)?.setDuration(180)?.start()

        val targetX = if (snappedToRight) marginPx else (screenWidth - sizePx - marginPx)
        animateX(targetX)
        scheduleIdleCollapse()
    }

    private fun animateX(targetX: Int) {
        val params = layoutParams ?: return
        val root = overlayRoot ?: return
        collapseAnimator?.cancel()
        collapseAnimator = ValueAnimator.ofInt(params.x, targetX).apply {
            duration = 220L
            interpolator = DecelerateInterpolator()
            addUpdateListener { anim ->
                params.x = anim.animatedValue as Int
                runCatching { windowManager.updateViewLayout(root, params) }
            }
            start()
        }
    }

    private fun showRecording() {
        orbRing?.setMode(KyvantaOrbRingView.Mode.RECORDING)
        animScope.launch {
            var expand = true
            while (isActive) {
                val s = if (expand) 1.12f else 0.94f
                orbRing?.animate()?.scaleX(s)?.scaleY(s)?.setDuration(400)?.start()
                orbImage?.animate()?.scaleX(s)?.scaleY(s)?.setDuration(400)?.start()
                expand = !expand
                delay(400)
            }
        }
    }

    private fun showProcessing() {
        orbRing?.setMode(KyvantaOrbRingView.Mode.PROCESSING)
        animScope.launch {
            while (isActive) {
                orbImage?.animate()?.alpha(0.65f)?.setDuration(350)?.start()
                delay(350)
                orbImage?.animate()?.alpha(1f)?.setDuration(350)?.start()
                delay(350)
            }
        }
    }

    private fun showCompleted() {
        orbRing?.apply {
            clearAnimation(); scaleX = 1f; scaleY = 1f
            setMode(KyvantaOrbRingView.Mode.COMPLETED)
        }
        orbImage?.apply { clearAnimation(); alpha = 1f; scaleX = 1f; scaleY = 1f }
    }

    private fun showError() {
        orbRing?.apply {
            clearAnimation(); scaleX = 1f; scaleY = 1f
            setMode(KyvantaOrbRingView.Mode.ERROR)
        }
        animScope.launch {
            repeat(3) {
                orbImage?.animate()?.translationX(10f)?.setDuration(80)?.start()
                delay(80)
                orbImage?.animate()?.translationX(-10f)?.setDuration(80)?.start()
                delay(80)
            }
            orbImage?.animate()?.translationX(0f)?.setDuration(80)?.start()
        }
    }
}
