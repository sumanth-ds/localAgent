package com.localagent.dictation

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * DictationAccessibilityService — monitors focused editable fields and feeds
 * them to [TextInsertionController] for cursor-preserving text insertion.
 *
 * Privacy contract:
 *   - ONLY accesses the currently FOCUSED editable node via findFocus(FOCUS_INPUT).
 *   - NEVER traverses the full window tree to read other content.
 *   - NEVER reads text from non-editable or non-focused nodes.
 *   - NEVER accesses password fields (input type check blocks them).
 *   - Works in conjunction with the existing Agent AccessibilityService
 *     (this service adds dictation-specific focus tracking).
 */
class DictationAccessibilityService : AccessibilityService() {

    companion object {
        private const val TAG = "DictationA11yService"

        @Volatile
        var activeInstance: DictationAccessibilityService? = null
            private set
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val delayedFocusCheck = Runnable { updateFocusedNode(allowDelayedRetry = false) }

    override fun onServiceConnected() {
        super.onServiceConnected()
        activeInstance = this
        Log.i(TAG, "DictationAccessibilityService connected")
        GlobalAssistantOverlayService.getInstance(this).show()
        GlobalAssistantForegroundService.startIfPermitted(this)
        updateFocusedNode()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_FOCUSED -> {
                val src = event.source
                if (src != null && src.isEditable && !isPasswordField(src)) {
                    mainHandler.removeCallbacks(delayedFocusCheck)
                    TextInsertionController.getInstance(this).updateFocusedNode(src)
                    return
                }
                updateFocusedNode(allowDelayedRetry = true)
            }
            AccessibilityEvent.TYPE_VIEW_TEXT_SELECTION_CHANGED -> {
                val src = event.source
                if (src != null && src.isEditable && !isPasswordField(src)) {
                    mainHandler.removeCallbacks(delayedFocusCheck)
                    TextInsertionController.getInstance(this).updateFocusedNode(src)
                    return
                }
                updateFocusedNode(allowDelayedRetry = false)
            }
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOWS_CHANGED,
            AccessibilityEvent.TYPE_VIEW_CLICKED -> {
                updateFocusedNode(allowDelayedRetry = true)
            }
        }
    }

    override fun onInterrupt() {
        Log.w(TAG, "AccessibilityService interrupted")
        TextInsertionController.getInstance(this).updateFocusedNode(null)
    }

    override fun onUnbind(intent: Intent?): Boolean {
        mainHandler.removeCallbacks(delayedFocusCheck)
        activeInstance = null
        TextInsertionController.getInstance(this).updateFocusedNode(null)
        GlobalAssistantOverlayService.getInstance(this).hide()
        return super.onUnbind(intent)
    }

    /**
     * Programmatically disables this AccessibilityService (Android 7.0+ / API 24+)
     * so banking/UPI apps (e.g. UPI Lite) do not flag an active AccessibilityService.
     */
    fun disableService(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            mainHandler.removeCallbacks(delayedFocusCheck)
            TextInsertionController.getInstance(this).updateFocusedNode(null)
            disableSelf()
            activeInstance = null
            Log.i(TAG, "DictationAccessibilityService disabled via disableSelf()")
            true
        } else {
            false
        }
    }

    /**
     * Re-queries the currently focused editable input node on demand.
     */
    fun queryFocusedEditableNode(): AccessibilityNodeInfo? {
        val node = findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            ?: rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            ?: return null
        return if (node.isEditable && !isPasswordField(node)) node else null
    }

    // ─── Private ──────────────────────────────────────────────────────────────

    /**
     * Find the currently focused INPUT node (the text field the user is typing into).
     * Returns null and clears the controller if no suitable node is found.
     */
    private fun updateFocusedNode(allowDelayedRetry: Boolean = false) {
        try {
            // Do not clear the target app's focused node when our own translucent
            // DictationMicLauncherActivity briefly comes to the foreground.
            val activePkg = rootInActiveWindow?.packageName?.toString()
            if (activePkg == packageName && DictationSessionManager.getInstance(this) {}.getCurrentState().isActive()) {
                return
            }

            // ONLY use FOCUS_INPUT — this returns exactly the focused editable field.
            // We never use FOCUS_ACCESSIBILITY or traverse window roots.
            val node: AccessibilityNodeInfo? =
                findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                    ?: rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)

            if (node == null) {
                TextInsertionController.getInstance(this).updateFocusedNode(null)
                if (allowDelayedRetry) {
                    // Apps like YouTube focus their search EditText ~200-400ms after
                    // TYPE_VIEW_CLICKED / TYPE_WINDOW_STATE_CHANGED.
                    mainHandler.removeCallbacks(delayedFocusCheck)
                    mainHandler.postDelayed(delayedFocusCheck, 300L)
                }
                return
            }

            if (!node.isEditable) {
                TextInsertionController.getInstance(this).updateFocusedNode(null)
                return
            }

            if (isPasswordField(node)) {
                Log.d(TAG, "Focused node is a password field — not registering for insertion")
                TextInsertionController.getInstance(this).updateFocusedNode(null)
                return
            }

            Log.d(TAG, "Focused editable node: pkg=${node.packageName} class=${node.className}")
            TextInsertionController.getInstance(this).updateFocusedNode(node)

        } catch (e: Exception) {
            Log.e(TAG, "Error updating focused node", e)
        }
    }

    private fun isPasswordField(node: AccessibilityNodeInfo): Boolean {
        val it = node.inputType
        return node.isPassword ||
               (it and InputType.TYPE_TEXT_VARIATION_PASSWORD) != 0 ||
               (it and InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD) != 0 ||
               (it and InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD) != 0 ||
               (it and InputType.TYPE_NUMBER_VARIATION_PASSWORD) != 0
    }
}
