package expo.modules.voiceservice

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.widget.FrameLayout
import android.widget.TextView
import kotlin.math.abs

/**
 * Lightweight native floating orb view.
 * Owns only touch gesture detection (tap, drag, long-press) and visual state rendering.
 */
class FloatingAgentView(
    context: Context,
    private val onTap: () -> Unit,
    private val onLongPress: () -> Unit,
    private val onDragMove: (dx: Int, dy: Int) -> Unit,
    private val onDragEnd: () -> Unit
) : FrameLayout(context) {

    private val density = context.resources.displayMetrics.density
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val longPressTimeoutMs = ViewConfiguration.getLongPressTimeout().toLong().coerceAtLeast(450L)
    private val handler = Handler(Looper.getMainLooper())

    private val orbCircle = FrameLayout(context)
    private val statusLabel = TextView(context)

    private var downRawX = 0f
    private var downRawY = 0f
    private var lastRawX = 0f
    private var lastRawY = 0f
    private var isDragging = false
    private var longPressTriggered = false

    private val longPressRunnable = Runnable {
        if (!isDragging) {
            longPressTriggered = true
            onLongPress()
        }
    }

    init {
        val orbSize = (56 * density).toInt()
        orbCircle.layoutParams = LayoutParams(orbSize, orbSize, Gravity.CENTER)
        orbCircle.background = createOrbDrawable(Color.parseColor("#4F46E5"), Color.parseColor("#A5B4FC"))
        orbCircle.elevation = 10 * density

        statusLabel.apply {
            text = "K"
            setTextColor(Color.WHITE)
            textSize = 18f
            gravity = Gravity.CENTER
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
        }
        orbCircle.addView(statusLabel)
        addView(orbCircle)
    }

    fun updateVisualState(state: String) {
        val (fill, stroke, glyph) = when (state.uppercase()) {
            "LISTENING" -> Triple(Color.parseColor("#DC2626"), Color.parseColor("#FCA5A5"), "●")
            "PROCESSING", "PLANNING", "EXECUTING", "PROGRESS" ->
                Triple(Color.parseColor("#2563EB"), Color.parseColor("#93C5FD"), "⋯")
            "CONFIRMATION", "AWAITING_CONFIRMATION" ->
                Triple(Color.parseColor("#D97706"), Color.parseColor("#FCD34D"), "!")
            else -> Triple(Color.parseColor("#4F46E5"), Color.parseColor("#A5B4FC"), "K")
        }
        orbCircle.background = createOrbDrawable(fill, stroke)
        statusLabel.text = glyph
        contentDescription = "Kyvanta Floating Assistant ($state)"
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downRawX = event.rawX
                downRawY = event.rawY
                lastRawX = event.rawX
                lastRawY = event.rawY
                isDragging = false
                longPressTriggered = false
                handler.postDelayed(longPressRunnable, longPressTimeoutMs)
                return true
            }

            MotionEvent.ACTION_MOVE -> {
                val totalDx = event.rawX - downRawX
                val totalDy = event.rawY - downRawY
                if (!isDragging && (abs(totalDx) > touchSlop || abs(totalDy) > touchSlop)) {
                    isDragging = true
                    handler.removeCallbacks(longPressRunnable)
                }
                if (isDragging) {
                    val stepDx = (event.rawX - lastRawX).toInt()
                    val stepDy = (event.rawY - lastRawY).toInt()
                    lastRawX = event.rawX
                    lastRawY = event.rawY
                    onDragMove(stepDx, stepDy)
                }
                return true
            }

            MotionEvent.ACTION_UP -> {
                handler.removeCallbacks(longPressRunnable)
                if (isDragging) {
                    onDragEnd()
                } else if (!longPressTriggered) {
                    onTap()
                }
                return true
            }

            MotionEvent.ACTION_CANCEL -> {
                handler.removeCallbacks(longPressRunnable)
                if (isDragging) {
                    onDragEnd()
                }
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    private fun createOrbDrawable(fillColor: Int, strokeColor: Int): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(fillColor)
            setStroke((2 * density).toInt(), strokeColor)
        }
    }
}
