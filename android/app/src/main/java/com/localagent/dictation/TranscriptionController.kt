package com.localagent.dictation

import android.util.Log

/**
 * TranscriptionController — the core deduplication engine for live Whisper results.
 *
 * Problem it solves:
 *   Whisper processes audio in overlapping chunks and revises earlier words as it hears more.
 *   Without this controller, three successive inferences:
 *     1. "I want to meet"
 *     2. "I want to meet you"
 *     3. "I want to meet you tomorrow"
 *   would cause the target field to contain:
 *     "I want to meet I want to meet you I want to meet you tomorrow"
 *
 * Solution:
 *   Maintain a COMMITTED text (already inserted, immutable) and PROVISIONAL text
 *   (the unstable tail — may be revised). On each new inference, find the longest stable
 *   prefix matching the previous full hypothesis, commit only the newly stable words,
 *   and keep the rest provisional.
 *
 * Thread-safety: all public methods are @Synchronized.
 */
class TranscriptionController {

    companion object {
        private const val TAG = "TranscriptionController"
        /**
         * Minimum number of consecutive inferences a word must appear unchanged
         * before it is considered stable enough to commit.
         */
        private const val STABILITY_THRESHOLD = 2
    }

    /** All text that has been committed (inserted) this session. Immutable once committed. */
    private val committedWords = mutableListOf<String>()

    /** Index in [committedWords] where the current utterance segment begins. */
    private var segmentStartWordIndex: Int = 0

    /** Text not yet committed — the volatile trailing portion of the last hypothesis. */
    private var provisionalText: String = ""

    /** The full text of the previous hypothesis for change detection. */
    private var previousHypothesis: String = ""

    /** Word-level stability counter: how many consecutive times each word appeared at that index. */
    private val wordStabilityCounts = mutableListOf<Int>()

    /** Words from the previous inference at each position. */
    private val previousWords = mutableListOf<String>()

    // ─── Public API ───────────────────────────────────────────────────────────

    /**
     * Process a new Whisper hypothesis (the full text from the latest inference chunk).
     *
     * @param fullHypothesis Complete text from latest Whisper inference.
     * @return [TranscriptionDelta] containing ONLY the newly stable words to insert,
     *         plus the updated provisional text for display.
     *         Returns null if the hypothesis adds nothing new.
     */
    @Synchronized
    fun onInferenceResult(fullHypothesis: String): TranscriptionDelta? {
        val trimmed = fullHypothesis.trim()
        if (trimmed.isEmpty()) return null
        if (trimmed == previousHypothesis) return null

        Log.d(TAG, "onInferenceResult: committed='${committedWords.joinToString(" ")}' hypothesis='$trimmed'")

        val newWords = tokenize(trimmed)

        // Find how many words committed in the CURRENT segment align with the beginning
        // of the new hypothesis (the hypothesis must start with this segment's committed words)
        val segmentCommittedCount = committedWords.size - segmentStartWordIndex
        val alignedFromCommitted = alignWithCommitted(newWords, segmentCommittedCount)

        if (!alignedFromCommitted) {
            // Hypothesis diverged from committed text — safety: do not revert committed text
            // Keep provisional as the entire hypothesis beyond the committed portion
            val hypothesisAfterCommitted = newWords.drop(segmentCommittedCount)
            provisionalText = hypothesisAfterCommitted.joinToString(" ")
            previousHypothesis = trimmed
            Log.w(TAG, "Hypothesis diverged from committed words. Provisional updated.")
            return TranscriptionDelta(
                newlyCommittedWords = "",
                updatedProvisional = provisionalText
            )
        }

        // Words in hypothesis beyond what is already committed in this segment
        val candidateWords = newWords.drop(segmentCommittedCount)

        // Update stability tracking
        updateStabilityTracking(candidateWords)

        // Determine how many candidate words are now stable
        val stableCount = computeStableCount()

        val newlyCommitted = candidateWords.take(stableCount)
        val remainingProvisional = candidateWords.drop(stableCount)

        // Advance committed list
        committedWords.addAll(newlyCommitted)

        // Trim stability tracking to match new provisional
        val trimmedStability = wordStabilityCounts.drop(stableCount)
        wordStabilityCounts.clear()
        wordStabilityCounts.addAll(trimmedStability)
        val trimmedPrevWords = previousWords.drop(stableCount)
        previousWords.clear()
        previousWords.addAll(trimmedPrevWords)

        provisionalText = remainingProvisional.joinToString(" ")
        previousHypothesis = trimmed

        val newlyCommittedText = newlyCommitted.joinToString(" ")

        Log.d(TAG, "Newly committed: '$newlyCommittedText' | Provisional: '$provisionalText'")

        return TranscriptionDelta(
            newlyCommittedWords = if (newlyCommittedText.isNotEmpty()) {
                // Prefix with space only when appending to existing committed text
                if (committedWords.size > newlyCommitted.size) " $newlyCommittedText" else newlyCommittedText
            } else "",
            updatedProvisional = provisionalText
        )
    }

    /**
     * Commit any remaining provisional text and start a fresh utterance segment
     * without clearing the session's [committedWords].
     * Used when the user pauses / takes a gap while the mic remains active.
     *
     * @return The newly committed text (with leading space if appending), or empty string.
     */
    @Synchronized
    fun commitSegment(): String {
        val remaining = provisionalText.trim()
        val remainingWords = if (remaining.isNotEmpty()) tokenize(remaining) else emptyList()
        if (remainingWords.isNotEmpty()) {
            committedWords.addAll(remainingWords)
            Log.i(TAG, "Committed segment provisional: '$remaining'")
        }
        val prefix = if (committedWords.size > remainingWords.size && remainingWords.isNotEmpty()) " " else ""
        provisionalText = ""
        wordStabilityCounts.clear()
        previousWords.clear()
        previousHypothesis = ""
        segmentStartWordIndex = committedWords.size
        return if (remaining.isNotEmpty()) "$prefix$remaining" else ""
    }

    /**
     * Flush remaining provisional text as committed when recording stops.
     * Call this after the last Whisper inference to finalize the session.
     *
     * @return The remaining provisional text that should be inserted.
     */
    @Synchronized
    fun finalize(): String {
        val result = commitSegment()
        segmentStartWordIndex = 0
        return result
    }

    /**
     * Complete transcript committed this session (excluding unflushed provisional).
     */
    @Synchronized
    fun getCommittedText(): String = committedWords.joinToString(" ")

    /**
     * Current provisional (not-yet-committed) text.
     */
    @Synchronized
    fun getProvisionalText(): String = provisionalText

    /**
     * Reset for a new dictation session.
     */
    @Synchronized
    fun reset() {
        committedWords.clear()
        segmentStartWordIndex = 0
        provisionalText = ""
        previousHypothesis = ""
        wordStabilityCounts.clear()
        previousWords.clear()
        Log.d(TAG, "TranscriptionController reset")
    }

    // ─── Private helpers ──────────────────────────────────────────────────────

    private fun tokenize(text: String): List<String> =
        text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }

    /**
     * Verify the new hypothesis starts with (or is compatible with) already-committed words.
     * Returns false if committed text cannot be found as a prefix.
     */
    private fun alignWithCommitted(newWords: List<String>, segmentCommittedCount: Int): Boolean {
        if (segmentCommittedCount == 0) return true
        if (newWords.size < segmentCommittedCount) return false

        // Case-insensitive word-level comparison with punctuation tolerance
        for (i in 0 until segmentCommittedCount) {
            val committed = committedWords[segmentStartWordIndex + i].lowercase().trimEnd('.', ',', '!', '?', ';', ':')
            val candidate = newWords[i].lowercase().trimEnd('.', ',', '!', '?', ';', ':')
            if (committed != candidate) {
                Log.w(TAG, "Alignment mismatch at index $i: committed='${committedWords[segmentStartWordIndex + i]}' vs new='${newWords[i]}'")
                return false
            }
        }
        return true
    }

    /**
     * Update the per-word stability counter.
     * A word is stable when it has appeared at the same position in [STABILITY_THRESHOLD]
     * consecutive inferences.
     */
    private fun updateStabilityTracking(candidateWords: List<String>) {
        // Grow/shrink stability tracking to match candidate word count
        while (wordStabilityCounts.size < candidateWords.size) {
            wordStabilityCounts.add(0)
            previousWords.add("")
        }
        while (wordStabilityCounts.size > candidateWords.size) {
            wordStabilityCounts.removeAt(wordStabilityCounts.lastIndex)
            previousWords.removeAt(previousWords.lastIndex)
        }

        for (i in candidateWords.indices) {
            val word = candidateWords[i]
            val prevWord = previousWords.getOrElse(i) { "" }
            val normalizedWord = word.lowercase().trimEnd('.', ',', '!', '?', ';', ':')
            val normalizedPrev = prevWord.lowercase().trimEnd('.', ',', '!', '?', ';', ':')

            if (normalizedWord == normalizedPrev) {
                wordStabilityCounts[i] = (wordStabilityCounts.getOrElse(i) { 0 }) + 1
            } else {
                wordStabilityCounts[i] = 1
                previousWords[i] = word
            }
        }
    }

    /**
     * Find the count of leading words that have met the stability threshold.
     * Stability must be contiguous from the start — a word is stable only if all
     * preceding words are also stable (Whisper cannot revise word[2] without revising word[1]).
     */
    private fun computeStableCount(): Int {
        var count = 0
        for (stability in wordStabilityCounts) {
            if (stability >= STABILITY_THRESHOLD) {
                count++
            } else {
                break // stop at first unstable word
            }
        }
        return count
    }
}

/**
 * Result of processing one Whisper inference result.
 *
 * @param newlyCommittedWords Text to INSERT into the target field (may be empty).
 *                            Already prefixed with a space when appropriate.
 * @param updatedProvisional  Current provisional tail — display-only, do NOT insert.
 */
data class TranscriptionDelta(
    val newlyCommittedWords: String,
    val updatedProvisional: String
)
