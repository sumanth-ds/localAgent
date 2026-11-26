package expo.modules.voiceservice

import android.content.Context
import android.content.Intent
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkObject
import io.mockk.unmockkAll
import io.mockk.verify
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class VoiceForegroundServiceTest {

    @BeforeEach
    fun setUp() {
        mockkObject(OverlayPermissionManager)
    }

    @AfterEach
    fun tearDown() {
        unmockkAll()
    }

    @Test
    fun `rejects capture immediately when RECORD_AUDIO is missing`() {
        val context = mockk<Context>(relaxed = true)
        every { OverlayPermissionManager.hasRecordAudioPermission(context) } returns false

        val result = VoiceForegroundService.startCaptureWithAuthorization(context, "s1")

        assertFalse(result.success)
        assertEquals("RECORD_AUDIO_MISSING", result.errorCode)
    }

    @Test
    fun `falls back to VoiceCaptureTrampolineActivity when app is backgrounded`() {
        val context = mockk<Context>(relaxed = true)
        every { OverlayPermissionManager.hasRecordAudioPermission(context) } returns true
        every { OverlayPermissionManager.isAppInForeground(context) } returns false

        val result = VoiceForegroundService.startCaptureWithAuthorization(context, "s2")

        assertTrue(result.success)
        assertTrue(result.usedTrampoline)
        verify(exactly = 1) { context.startActivity(any<Intent>()) }
    }

    @Test
    fun `returns recoverable error when background activity launch is blocked by OS`() {
        val context = mockk<Context>(relaxed = true)
        every { OverlayPermissionManager.hasRecordAudioPermission(context) } returns true
        every { OverlayPermissionManager.isAppInForeground(context) } returns false
        every { context.startActivity(any<Intent>()) } throws SecurityException("BAL blocked")

        val result = VoiceForegroundService.startCaptureWithAuthorization(context, "s3")

        assertFalse(result.success)
        assertEquals("BACKGROUND_ACTIVITY_BLOCKED", result.errorCode)
    }
}
