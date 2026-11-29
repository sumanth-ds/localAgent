package com.localagent.dictation

import android.accessibilityservice.AccessibilityService
import android.content.Intent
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
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        Log.i(TAG, "DictationAccessibilityService connected")
        updateFocusedNode()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_FOCUSED,
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> {
                updateFocusedNode()
            }
            AccessibilityEvent.TYPE_VIEW_CLICKED -> {
                // User tapped something — re-check focus
                updateFocusedNode()
            }
        }
    }

    override fun onInterrupt() {
        Log.w(TAG, "AccessibilityService interrupted")
        TextInsertionController.getInstance(this).updateFocusedNode(null)
    }

    override fun onUnbind(intent: Intent?): Boolean {
        TextInsertionController.getInstance(this).updateFocusedNode(null)
        return super.onUnbind(intent)
    }

    // ─── Private ──────────────────────────────────────────────────────────────

    /**
     * Find the currently focused INPUT node (the text field the user is typing into).
     * Returns null and clears the controller if no suitable node is found.
     */
    private fun updateFocusedNode() {
        try {
            // ONLY use FOCUS_INPUT — this returns exactly the focused editable field.
            // We never use FOCUS_ACCESSIBILITY or traverse window roots.
            val node: AccessibilityNodeInfo? = findFocus(AccessibilityNodeInfo.FOCUS_INPUT)

            if (node == null) {
                TextInsertionController.getInstance(this).updateFocusedNode(null)
                return
            }

            if (!node.isEditable) {
                node.recycle()
                TextInsertionController.getInstance(this).updateFocusedNode(null)
                return
            }

            if (isPasswordField(node)) {
                Log.d(TAG, "Focused node is a password field — not registering for insertion")
                node.recycle()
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
