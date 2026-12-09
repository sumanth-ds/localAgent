package com.localagent.dictation

import android.inputmethodservice.InputMethodService
import android.text.InputType
import android.util.Log
import android.view.View
import android.view.inputmethod.EditorInfo

/**
 * DictationInputMethodService — custom IME providing the highest-fidelity text insertion.
 *
 * Uses [InputConnection.commitText] for committed (stable) words and
 * [InputConnection.setComposingText] for provisional (unstable) words.
 *
 * The user does NOT need to switch to this keyboard to use Kyvanta dictation;
 * AccessibilityService is the fallback when this IME is not active.
 * However, enabling this IME unlocks:
 *   - Composing text underline (provisional word preview)
 *   - Exact cursor positioning without reading existing field content
 *   - Zero risk of full-field replacement
 *
 * Registration: declare in AndroidManifest.xml with BIND_INPUT_METHOD permission.
 */
class DictationInputMethodService : InputMethodService() {

    companion object {
        private const val TAG = "DictationIME"
    }

    @Volatile
    private var isInputActive: Boolean = false

    override fun onCreate() {
        super.onCreate()
        // Register with TextInsertionController so it can reach us
        TextInsertionController.getInstance(this).registerIme(this)
        Log.i(TAG, "DictationInputMethodService created")
    }

    override fun onDestroy() {
        TextInsertionController.getInstance(this).registerIme(null)
        super.onDestroy()
        Log.i(TAG, "DictationInputMethodService destroyed")
    }

    override fun onCreateInputView(): View? {
        // This IME renders no keyboard UI — it is an invisible dictation engine.
        // Return null so the keyboard tray shows nothing (the floating mic is the UI).
        return null
    }

    override fun onStartInput(attribute: EditorInfo?, restarting: Boolean) {
        super.onStartInput(attribute, restarting)
        Log.d(TAG, "onStartInput: type=${attribute?.inputType} restarting=$restarting")
        val isEditable = attribute != null && attribute.inputType != InputType.TYPE_NULL
        val isPassword = attribute != null && (
            (attribute.inputType and InputType.TYPE_TEXT_VARIATION_PASSWORD) != 0 ||
            (attribute.inputType and InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD) != 0 ||
            (attribute.inputType and InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD) != 0 ||
            (attribute.inputType and InputType.TYPE_NUMBER_VARIATION_PASSWORD) != 0
        )
        val usableInput = isEditable && !isPassword
        isInputActive = usableInput
        TextInsertionController.getInstance(this).notifyImeInputState(usableInput)
    }

    override fun onFinishInput() {
        super.onFinishInput()
        Log.d(TAG, "onFinishInput")
        isInputActive = false
        TextInsertionController.getInstance(this).notifyImeInputState(false)
    }

    // ─── Insertion API (called by TextInsertionController) ────────────────────

    /**
     * Returns true when this IME has an active, writable InputConnection.
     * Note: [onCreateInputView] returns null (invisible dictation IME), so we track
     * [isInputActive] from [onStartInput]/[onFinishInput] instead of [isInputViewShown].
     */
    fun hasActiveInputConnection(): Boolean {
        return currentInputConnection != null && isInputActive
    }

    /**
     * Insert committed (stable) dictated text at the current cursor position.
     * Uses commitText so the text becomes permanent in the field.
     *
     * @param text Text to insert. Should NOT be empty.
     */
    fun commitDictatedText(text: String) {
        val ic = currentInputConnection ?: run {
            Log.w(TAG, "commitDictatedText: no InputConnection")
            return
        }
        ic.beginBatchEdit()
        // Finish any existing composing text first
        ic.finishComposingText()
        // commitText inserts at cursor; cursor advances to position 1 (after inserted text)
        ic.commitText(text, 1)
        ic.endBatchEdit()
        Log.d(TAG, "commitDictatedText: '$text'")
    }

    /**
     * Show provisional (unstable) transcription as composing text.
     * This text has an underline indicator and can be replaced without committing.
     *
     * @param provisional Current provisional words (the unstable tail of the transcription).
     */
    fun showComposingText(provisional: String) {
        val ic = currentInputConnection ?: return
        ic.setComposingText(provisional, 1)
    }

    /**
     * Remove composing text without committing it (e.g., on session cancel).
     */
    fun clearComposingText() {
        val ic = currentInputConnection ?: return
        ic.setComposingText("", 1)
        ic.finishComposingText()
    }
}
