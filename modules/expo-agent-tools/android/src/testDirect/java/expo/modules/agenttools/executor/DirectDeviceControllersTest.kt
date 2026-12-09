package expo.modules.agenttools.executor

import android.content.Context
import android.os.PowerManager
import expo.modules.agenttools.accessibility.AgentAccessibilityService
import expo.modules.agenttools.testing.AccessibilityStateTestHook
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class DirectDeviceControllersTest {

    @BeforeEach
    fun setUp() {
        AccessibilityStateTestHook.reset()
        setServiceInstance(null)
    }

    @AfterEach
    fun tearDown() {
        AccessibilityStateTestHook.reset()
        setServiceInstance(null)
    }

    @Test
    fun `device state exposes foreground package when accessibility service is running`() {
        setServiceInstance(mockk(relaxed = true))
        AccessibilityStateTestHook.setForeground("com.example.app", "com.example.app.MainActivity")
        val powerManager = mockk<PowerManager> { every { isInteractive } returns true }
        val context = mockk<Context>(relaxed = true)
        every { context.getSystemService(Context.POWER_SERVICE) } returns powerManager

        val state = DeviceStateController.getDeviceState(context)

        assertEquals("com.example.app", state.getString("foregroundPackage"))
        assertEquals("com.example.app.MainActivity", state.getString("foregroundActivity"))
        assertTrue(state.getBoolean("isScreenInteractive"))
        assertTrue(state.getBoolean("isAccessibilityRunning"))
    }

    private fun setServiceInstance(service: AgentAccessibilityService?) {
        AgentAccessibilityService::class.java
            .getDeclaredField("instance")
            .apply { isAccessible = true }
            .set(null, service)
    }
}
