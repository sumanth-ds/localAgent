package expo.modules.agenttools.security

import android.os.Debug
import io.mockk.every
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("SecurityCheckManager debugger and root detection")
class SecurityCheckManagerTest {

    @BeforeEach
    fun setUp() {
        mockkStatic(Debug::class)
        every { Debug.isDebuggerConnected() } returns false
        every { Debug.waitingForDebugger() } returns false
    }

    @AfterEach
    fun tearDown() {
        unmockkAll()
    }

    @Test
    fun `no debugger reports clean`() {
        assertFalse(SecurityCheckManager.isDebuggerAttached())
    }

    @Test
    fun `attached debugger is detected`() {
        every { Debug.isDebuggerConnected() } returns true

        assertTrue(SecurityCheckManager.isDebuggerAttached())
    }

    @Test
    fun `waiting debugger is detected`() {
        every { Debug.waitingForDebugger() } returns true

        assertTrue(SecurityCheckManager.isDebuggerAttached())
    }

    @Test
    fun `ordinary host file system is not reported as rooted`() {
        assertFalse(SecurityCheckManager.isDeviceRooted())
    }
}
