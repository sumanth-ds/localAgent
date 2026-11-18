package com.localagent.voice.tts

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("SentenceChunker streaming TTS segmentation")
class SentenceChunkerTest {

    @Test
    fun `punctuation followed by whitespace releases a chunk`() {
        val chunker = SentenceChunker()

        assertEquals(emptyList<String>(), chunker.appendToken("Hello"))
        assertEquals(emptyList<String>(), chunker.appendToken(" world"))
        assertEquals(listOf("Hello world."), chunker.appendToken(". "))
    }

    @Test
    fun `multiple sentences in one token are released together`() {
        val chunker = SentenceChunker()

        val chunks = chunker.appendToken("First sentence. Second sentence. ")

        assertEquals(listOf("First sentence.", "Second sentence."), chunks)
        assertNull(chunker.flush())
    }

    @Test
    fun `unterminated text stays buffered`() {
        val chunker = SentenceChunker()

        assertEquals(emptyList<String>(), chunker.appendToken("This is still"))
        assertEquals(emptyList<String>(), chunker.appendToken(" streaming"))

        assertEquals("This is still streaming", chunker.flush())
    }

    @Test
    fun `comma boundaries are treated as chunk boundaries`() {
        val chunker = SentenceChunker()

        val chunks = chunker.appendToken("Well, that depends. ")

        assertEquals(listOf("Well,", "that depends."), chunks)
    }

    @Test
    fun `flush returns null once the buffer is drained`() {
        val chunker = SentenceChunker()
        chunker.appendToken("Complete sentence. ")

        assertNull(chunker.flush())
        assertNull(chunker.flush())
    }

    @Test
    fun `long text without punctuation flushes at the word ceiling`() {
        val chunker = SentenceChunker(maxWordsPerChunk = 18)
        val words = (1..18).joinToString(" ") { "word$it" }

        val chunks = chunker.appendToken(words)

        assertEquals(listOf(words), chunks)
        assertNull(chunker.flush())
    }

    @Test
    fun `word ceiling is configurable and counts words correctly`() {
        val chunker = SentenceChunker(maxWordsPerChunk = 4)

        assertEquals(emptyList<String>(), chunker.appendToken("one two three"))
        assertEquals(listOf("one two three four"), chunker.appendToken(" four"))
    }

    @Test
    fun `reset discards buffered text`() {
        val chunker = SentenceChunker()
        chunker.appendToken("Buffered text that should vanish")

        chunker.reset()

        assertNull(chunker.flush())
    }

    @Test
    fun `newline followed by whitespace terminates the current chunk`() {
        val chunker = SentenceChunker()

        val chunks = chunker.appendToken("Line one\n Line two")

        assertEquals(listOf("Line one"), chunks)
        assertEquals("Line two", chunker.flush())
    }

    @Test
    fun `blank tokens do not produce chunks`() {
        val chunker = SentenceChunker()

        assertTrue(chunker.appendToken("").isEmpty())
        assertTrue(chunker.appendToken("   ").isEmpty())
        assertNull(chunker.flush())
    }
}
