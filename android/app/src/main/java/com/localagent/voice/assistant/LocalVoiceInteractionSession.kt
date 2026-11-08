package com.localagent.voice.assistant

import android.app.assist.AssistContent
import android.app.assist.AssistStructure
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.service.voice.VoiceInteractionSession
import android.util.Log
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Handles an active system assistant interaction.
 *
 * Provides a lightweight native overlay drawer with visual status orb,
 * binds directly to DefaultVoiceSessionCoordinator for mutual exclusion,
 * and enforces privacy-by-design for assist and screenshot callbacks.
 */
class LocalVoiceInteractionSession(
    context: Context
) : VoiceInteractionSession(context) {

    companion object {
        private const val TAG = "LocalVoiceSession"
    }

    private val sessionCoordinator = DefaultVoiceSessionCoordinator.getInstance(context)
    private var activeHandle: VoiceSessionHandle? = null

    private var statusTextView: TextView? = null

    override fun onCreate() {
        super.onCreate()
        setTheme(android.R.style.Theme_DeviceDefault_Light_NoActionBar)
    }

    override fun onCreateContentView(): View {
        // Build lightweight native assistant overlay drawer
        val rootLayout = FrameLayout(context).apply {
            setBackgroundColor(Color.TRANSPARENT)
        }

        val drawerCard = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(48, 36, 48, 64)

            val bg = GradientDrawable().apply {
                setColor(Color.parseColor("#12141A"))
                cornerRadii = floatArrayOf(48f, 48f, 48f, 48f, 0f, 0f, 0f, 0f)
            }
            background = bg
        }

        // Orb indicator
        val orbView = View(context).apply {
            val orbBg = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#3B82F6"))
            }
            background = orbBg
            layoutParams = LinearLayout.LayoutParams(96, 96).apply {
                bottomMargin = 24
            }
        }

        val titleView = TextView(context).apply {
            text = "Kyvanta Assistant"
            setTextColor(Color.WHITE)
            textSize = 18f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        statusTextView = TextView(context).apply {
            text = "Listening locally..."
            setTextColor(Color.parseColor("#9CA3AF"))
            textSize = 14f
            gravity = Gravity.CENTER
            setPadding(0, 8, 0, 0)
        }

        drawerCard.addView(orbView)
        drawerCard.addView(titleView)
        drawerCard.addView(statusTextView)

        val drawerParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        )
        rootLayout.addView(drawerCard, drawerParams)

        return rootLayout
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        Log.i(TAG, "System assistant session shown. showFlags=$showFlags")

        // 1. Create unique system session handle (pre-empts any active in-app session)
        val handle = sessionCoordinator.createSession(InvocationSource.SYSTEM_ASSISTANT)
        activeHandle = handle

        // 2. Start continuous listening on shared VoiceSessionManager
        val started = sessionCoordinator.startListening(handle.sessionId)
        statusTextView?.text = if (started) "Listening locally..." else "Microphone busy"
    }

    override fun onHide() {
        Log.i(TAG, "System assistant session hidden.")
        activeHandle?.let {
            sessionCoordinator.endSession(it.sessionId, "Session hidden by user")
        }
        activeHandle = null
        super.onHide()
    }

    override fun onDestroy() {
        activeHandle?.let {
            sessionCoordinator.endSession(it.sessionId, "Session destroyed")
        }
        activeHandle = null
        super.onDestroy()
    }

    // --- Privacy-by-Design Assist Callbacks ---

    @Deprecated("Deprecated in Android API 29")
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun onHandleAssist(data: Bundle?, structure: AssistStructure?, content: AssistContent?) {
        super.onHandleAssist(data, structure, content)
        // Privacy rule: screen hierarchy is voice-only by default and never persisted to disk or logged.
        // Screen context is strictly ephemeral and discarded after turn completion.
        Log.d(TAG, "Assist data received: transient in-memory processing only")
    }

    @Deprecated("Deprecated in Android API 29")
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun onHandleScreenshot(screenshot: Bitmap?) {
        super.onHandleScreenshot(screenshot)
        // Privacy rule: Raw bitmap is recycled immediately after analysis
        try {
            screenshot?.recycle()
        } catch (_: Exception) {}
        Log.d(TAG, "Screenshot received and safely recycled")
    }
}
