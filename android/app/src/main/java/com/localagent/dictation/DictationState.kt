package com.localagent.dictation

/**
 * Complete lifecycle states for a single dictation session.
 *
 * State machine transitions:
 *
 *   IDLE ──tap──► STARTING ──ready──► RECORDING ──stop/silence──► FINALIZING
 *                    │                    │                              │
 *                 error                 error                       COMMITTING
 *                    │                    │                              │
 *                    └──────────► ERROR ◄─┘                        COMPLETED
 *
 * Any state can transition to ERROR on exception.
 * ERROR always transitions back to IDLE after cleanup.
 */
enum class DictationState {
    /** No session active. Floating mic shows idle icon. */
    IDLE,

    /** Permission requested, audio initializing. Floating mic shows spinner. */
    STARTING,

    /** Audio is being captured and incrementally processed. Floating mic shows waveform. */
    RECORDING,

    /** A chunk is being processed by Whisper. Floating mic shows processing dots. */
    PROCESSING,

    /**
     * Recording has stopped; waiting for the final Whisper inference to complete.
     * Floating mic shows stop + processing indicator.
     */
    FINALIZING,

    /**
     * Final text is being inserted into the target field.
     * Floating mic remains in finalizing appearance.
     */
    COMMITTING,

    /** Session complete. Floating mic briefly shows success then returns to IDLE. */
    COMPLETED,

    /** An unrecoverable error occurred. Floating mic shows error icon. */
    ERROR;

    fun isTerminal(): Boolean = this == COMPLETED || this == ERROR
    fun isActive(): Boolean = this == RECORDING || this == PROCESSING || this == FINALIZING || this == COMMITTING
}

/**
 * Event emitted to React Native and the floating overlay on each state transition.
 */
data class DictationEvent(
    val state: DictationState,
    val provisional: String = "",
    val committed: String = "",
    val errorCode: String? = null,
    val errorMessage: String? = null
)
