package com.localagent.voice.tts

/**
 * Text segmenter that splits streaming LLM token outputs into conversational phrase-sized chunks.
 *
 * Slices text on natural punctuation boundaries (commas, periods, question marks, newlines)
 * so TTS can begin synthesizing the first sentence immediately without waiting for the full LLM response.
 */
class SentenceChunker(
    private val minWordsPerChunk: Int = 3,
    private val maxWordsPerChunk: Int = 18
) {
    private val buffer = StringBuilder()
    private val punctuationRegex = Regex("(?<=[.!?,;:\n])\\s+")

    /**
     * Appends a new token and returns any complete sentence/phrase ready for TTS synthesis.
     */
    @Synchronized
    fun appendToken(token: String): List<String> {
        buffer.append(token)
        val text = buffer.toString()

        val splits = punctuationRegex.split(text)
        if (splits.size <= 1) {
            // Check if buffer is growing too large without punctuation
            val wordCount = text.trim().split(Regex("\\s+")).size
            if (wordCount >= maxWordsPerChunk) {
                val chunk = text.trim()
                buffer.clear()
                return listOf(chunk)
            }
            return emptyList()
        }

        val readyChunks = mutableListOf<String>()
        // All parts except the last one are terminated by punctuation
        for (i in 0 until splits.size - 1) {
            val chunk = splits[i].trim()
            if (chunk.isNotEmpty()) {
                readyChunks.add(chunk)
            }
        }

        // Keep the remaining unterminated text in the buffer
        buffer.clear()
        buffer.append(splits.last())
        return readyChunks
    }

    /**
     * Flushes any remaining text when LLM generation reaches completion.
     */
    @Synchronized
    fun flush(): String? {
        val remaining = buffer.toString().trim()
        buffer.clear()
        return if (remaining.isNotEmpty()) remaining else null
    }

    /**
     * Clears the internal buffer immediately (used during barge-in cancellation).
     */
    @Synchronized
    fun reset() {
        buffer.clear()
    }
}
