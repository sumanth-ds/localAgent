package com.localagent.dictation

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.inputmethodservice.InputMethodService
import android.os.Build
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

    /**
     * Tracks the cursor offset after our own ACTION_SET_TEXT so that apps which reset
     * textSelectionStart to 0 after ACTION_SET_TEXT still continue appending at the end.
     */
    @Volatile
    private var lastInsertedEndOffset: Int = -1
    @Volatile
    private var lastTargetPackage: String? = null
    private val clipboardSessionBuffer = StringBuilder()
    @Volatile
    private var usedClipboardFallback: Boolean = false

    fun resetInsertionCursor() {
        lastInsertedEndOffset = -1
        lastTargetPackage = null
        synchronized(clipboardSessionBuffer) {
            clipboardSessionBuffer.clear()
        }
        usedClipboardFallback = false
    }

    // ─── Registration API ──────────────────────────────────────────────────────

    fun registerIme(ime: DictationInputMethodService?) {
        activeIme.set(ime)
        Log.d(TAG, "IME registered: ${ime != null}")
    }

    fun updateFocusedNode(node: AccessibilityNodeInfo?) {
        val prev = focusedEditableNode.getAndSet(node)
        if (node == null || prev?.packageName != node.packageName) {
            lastInsertedEndOffset = -1
            lastTargetPackage = node?.packageName?.toString()
        }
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
            ?: DictationAccessibilityService.activeInstance?.queryFocusedEditableNode()?.also {
                focusedEditableNode.set(it)
            }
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
            // 1. Refresh node snapshot so existingText & cursor reflect previous insertions
            node.refresh()

            // 2. Read existing content (ignore placeholder / hint text) and cursor position
            val rawText = node.text?.toString().orEmpty()
            val hint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                node.hintText?.toString().orEmpty()
            } else {
                ""
            }
            val pkg = node.packageName?.toString()
            val isPlaceholderText =
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && node.isShowingHintText) ||
                    (hint.isNotEmpty() && rawText.equals(hint, ignoreCase = false)) ||
                    (rawText.isNotEmpty() &&
                        node.textSelectionStart < 0 &&
                        node.textSelectionEnd < 0 &&
                        lastTargetPackage != pkg)
            val existingText = if (isPlaceholderText) "" else rawText
            val rawSel = node.textSelectionStart
            val selectionStart = when {
                // If this app reset selectionStart to 0 right after our own ACTION_SET_TEXT,
                // continue from lastInsertedEndOffset instead of jumping back to the start.
                rawSel == 0 && lastInsertedEndOffset > 0 && pkg == lastTargetPackage && existingText.isNotEmpty() ->
                    minOf(lastInsertedEndOffset, existingText.length)
                rawSel in 0..existingText.length -> rawSel
                else -> existingText.length
            }

            // 3. Build new text: preserve content before and after cursor
            val before = existingText.substring(0, selectionStart)
            val after = if (selectionStart < existingText.length) existingText.substring(selectionStart) else ""
            val newText = "$before$text$after"

            // 4. Apply via ACTION_SET_TEXT
            val args = Bundle().apply {
                putString(
                    AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                    newText
                )
            }
            val success = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)

            if (!success) {
                Log.w(TAG, "ACTION_SET_TEXT failed, trying ACTION_PASTE")
                if (tryAccessibilityPaste(node, text)) {
                    return
                }
                Log.w(TAG, "ACTION_PASTE failed, falling back to clipboard")
                insertViaClipboard(text)
                return
            }

            // 5. Restore cursor to position after inserted text and remember offset
            val newCursor = before.length + text.length
            lastInsertedEndOffset = newCursor
            lastTargetPackage = pkg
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

    private fun tryAccessibilityPaste(node: AccessibilityNodeInfo, text: String): Boolean {
        return try {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(ClipData.newPlainText("Kyvanta Dictation", text))
            val pasted = node.performAction(AccessibilityNodeInfo.ACTION_PASTE)
            if (pasted) {
                Log.d(TAG, "ACTION_PASTE succeeded")
            }
            pasted
        } catch (e: Exception) {
            Log.w(TAG, "ACTION_PASTE error", e)
            false
        }
    }

    // ─── Clipboard fallback ───────────────────────────────────────────────────

    private fun insertViaClipboard(text: String) {
        try {
            val fullText = synchronized(clipboardSessionBuffer) {
                clipboardSessionBuffer.append(text)
                clipboardSessionBuffer.toString()
            }
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = ClipData.newPlainText("Kyvanta Dictation", fullText)
            clipboard.setPrimaryClip(clip)
            usedClipboardFallback = true
            Log.i(TAG, "Accumulated dictated text copied to clipboard (${fullText.length} chars)")
        } catch (e: Exception) {
            Log.e(TAG, "Clipboard fallback failed", e)
        }
    }

    /**
     * Shows a single toast once when a dictation session completes using clipboard fallback.
     */
    fun notifyClipboardSessionComplete() {
        if (!usedClipboardFallback) return
        val hasText = synchronized(clipboardSessionBuffer) { clipboardSessionBuffer.isNotEmpty() }
        if (!hasText) return
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            Toast.makeText(context, "Dictated text copied — tap paste", Toast.LENGTH_SHORT).show()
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
