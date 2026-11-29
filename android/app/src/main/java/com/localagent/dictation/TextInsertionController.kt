package com.localagent.dictation

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.inputmethodservice.InputMethodService
import android.os.Bundle
import android.text.InputType
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast
import java.util.concurrent.atomic.AtomicReference

/**
 * TextInsertionController — dispatches dictated text to the correct insertion mechanism.
 *
 * Priority chain:
 *   1. IME / [DictationInputMethodService] — uses InputConnection.commitText() / setComposingText()
 *   2. AccessibilityService — cursor-preserving ACTION_SET_TEXT on the focused editable node
 *   3. Clipboard fallback — text copied + toast shown
 *
 * This class is a singleton accessed by [DictationSessionManager] and [DictationInputMethodService].
 *
 * Thread-safety: [insertText] and [insertProvisional] may be called from any thread.
 *                They dispatch to the main thread internally for UI operations.
 */
class TextInsertionController private constructor(
    private val context: Context
) {

    companion object {
        private const val TAG = "TextInsertionController"

        @Volatile
        private var instance: TextInsertionController? = null

        fun getInstance(context: Context): TextInsertionController {
            return instance ?: synchronized(this) {
                instance ?: TextInsertionController(context.applicationContext).also {
                    instance = it
                }
            }
        }
    }

    // ─── IME connection reference (set by DictationInputMethodService) ─────────

    /**
     * Live reference to the active [DictationInputMethodService].
     * Null when our custom keyboard is not the active IME.
     */
    private val activeIme = AtomicReference<DictationInputMethodService?>(null)

    /**
     * Live reference to the focused AccessibilityNodeInfo.
     * Updated by [DictationAccessibilityService].
     */
    private val focusedEditableNode = AtomicReference<AccessibilityNodeInfo?>(null)

    // ─── Registration API ──────────────────────────────────────────────────────

    fun registerIme(ime: DictationInputMethodService?) {
        activeIme.set(ime)
        Log.d(TAG, "IME registered: ${ime != null}")
    }

    fun updateFocusedNode(node: AccessibilityNodeInfo?) {
        focusedEditableNode.set(node)
        val hasFocus = node != null || (activeIme.get()?.hasActiveInputConnection() == true)
        FloatingOverlayService.getInstance(context).onInputFieldFocusChanged(hasFocus)
    }

    fun notifyImeInputState(active: Boolean) {
        val hasFocus = active || (focusedEditableNode.get() != null)
        FloatingOverlayService.getInstance(context).onInputFieldFocusChanged(hasFocus)
    }

    // ─── Insertion API ─────────────────────────────────────────────────────────

    /**
     * Insert committed (stable) text into the target field.
     * This is a one-way, permanent operation — do not call with provisional text.
     */
    fun insertText(text: String) {
        if (text.isEmpty()) return
        Log.d(TAG, "insertText: '$text' | strategy=${selectStrategy()}")

        when (selectStrategy()) {
            InsertionStrategy.IME -> insertViaIme(text, isProvisional = false)
            InsertionStrategy.ACCESSIBILITY -> insertViaAccessibility(text)
            InsertionStrategy.CLIPBOARD -> insertViaClipboard(text)
        }
    }

    /**
     * Show provisional (unstable) text in the composing region.
     * Uses IME setComposingText — does NOT commit to the field.
     * Falls back to no-op if IME is not active (accessibility can't show composing text).
     */
    fun updateProvisionalText(provisional: String) {
        val ime = activeIme.get() ?: return
        if (!ime.hasActiveInputConnection()) return
        ime.showComposingText(provisional)
    }

    /**
     * Clear the provisional composing text without committing it.
     */
    fun clearProvisionalText() {
        activeIme.get()?.clearComposingText()
    }

    // ─── Strategy selection ────────────────────────────────────────────────────

    private fun selectStrategy(): InsertionStrategy {
        val ime = activeIme.get()
        if (ime != null && ime.hasActiveInputConnection()) {
            return InsertionStrategy.IME
        }
        val node = focusedEditableNode.get()
        if (node != null && node.isEditable && !isPasswordField(node)) {
            return InsertionStrategy.ACCESSIBILITY
        }
        return InsertionStrategy.CLIPBOARD
    }

    // ─── IME insertion ─────────────────────────────────────────────────────────

    private fun insertViaIme(text: String, isProvisional: Boolean) {
        val ime = activeIme.get() ?: run {
            Log.w(TAG, "IME not available, falling back to accessibility")
            insertViaAccessibility(text)
            return
        }
        if (isProvisional) {
            ime.showComposingText(text)
        } else {
            ime.commitDictatedText(text)
        }
    }

    // ─── Accessibility insertion ───────────────────────────────────────────────

    private fun insertViaAccessibility(text: String) {
        val node = focusedEditableNode.get()

        if (node == null || !node.isEditable) {
            Log.w(TAG, "No editable accessibility node found, falling back to clipboard")
            insertViaClipboard(text)
            return
        }

        if (isPasswordField(node)) {
            Log.w(TAG, "Refusing to insert into password field")
            return
        }

        try {
            // 1. Read existing content and cursor position
            val existingText = node.text?.toString() ?: ""
            val selectionStart = node.textSelectionStart.coerceAtLeast(0)

            // 2. Build new text: preserve content before and after cursor
            val before = existingText.substring(0, minOf(selectionStart, existingText.length))
            val after = if (selectionStart < existingText.length) existingText.substring(selectionStart) else ""
            val newText = "$before$text$after"

            // 3. Apply via ACTION_SET_TEXT
            val args = Bundle().apply {
                putString(
                    AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                    newText
                )
            }
            val success = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)

            if (!success) {
                Log.w(TAG, "ACTION_SET_TEXT failed, falling back to clipboard")
                insertViaClipboard(text)
                return
            }

            // 4. Restore cursor to position after inserted text
            val newCursor = before.length + text.length
            val cursorArgs = Bundle().apply {
                putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, newCursor)
                putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, newCursor)
            }
            node.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, cursorArgs)

            Log.d(TAG, "Accessibility insertion succeeded: cursor now at $newCursor")

        } catch (e: Exception) {
            Log.e(TAG, "Accessibility insertion error", e)
            insertViaClipboard(text)
        }
    }

    // ─── Clipboard fallback ───────────────────────────────────────────────────

    private fun insertViaClipboard(text: String) {
        try {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = ClipData.newPlainText("Kyvanta Dictation", text)
            clipboard.setPrimaryClip(clip)
            Log.i(TAG, "Text copied to clipboard as fallback")
            // Toast must run on main thread
            android.os.Handler(android.os.Looper.getMainLooper()).post {
                Toast.makeText(context, "Dictated text copied — long-press to paste", Toast.LENGTH_LONG).show()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Clipboard fallback failed", e)
        }
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private fun isPasswordField(node: AccessibilityNodeInfo): Boolean {
        val inputType = node.inputType
        return (inputType and InputType.TYPE_TEXT_VARIATION_PASSWORD) != 0 ||
               (inputType and InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD) != 0 ||
               (inputType and InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD) != 0 ||
               (inputType and InputType.TYPE_NUMBER_VARIATION_PASSWORD) != 0 ||
               node.isPassword
    }

    enum class InsertionStrategy { IME, ACCESSIBILITY, CLIPBOARD }
}
