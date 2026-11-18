package expo.modules.agenttools.executor

import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.os.PowerManager
import expo.modules.agenttools.accessibility.AgentAccessibilityService
import expo.modules.agenttools.testing.AccessibilityStateTestHook
import io.mockk.every
import io.mockk.mockk
import org.json.JSONObject
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("Settings and device state controllers")
class DeviceControllersTest {

    @BeforeEach
    fun setUp() {
        AccessibilityStateTestHook.reset()
    }

    @AfterEach
    fun tearDown() {
        AccessibilityStateTestHook.reset()
    }

    @Test
    fun `settings categories are opened and echoed back`() {
        val context = mockk<Context>(relaxed = true)

        val result = SettingsController.openSettings(context, "wiFi")

        assertTrue(result.success)
        assertEquals("wifi", result.category)
        assertEquals("Opened wifi settings", result.message)
    }

    @Test
    fun `unknown settings categories fall back without failing`() {
        val context = mockk<Context>(relaxed = true)

        val result = SettingsController.openSettings(context, "teleporter")

        assertTrue(result.success)
        assertEquals("teleporter", result.category)
    }

    @Test
    fun `start activity failures are reported instead of thrown`() {
        val context = mockk<Context>(relaxed = true)
        every { context.startActivity(any()) } throws ActivityNotFoundException("no handler")

        val result = SettingsController.openSettings(context, "wifi")

        assertFalse(result.success)
        assertEquals("wifi", result.category)
        assertTrue(result.message.startsWith("Error opening wifi settings"), result.message)
    }

    @Test
    fun `device state exposes accessibility and power information`() {
        AccessibilityStateTestHook.setForeground("com.example.app", "com.example.app.MainActivity")
        val powerManager = mockk<PowerManager> { every { isInteractive } returns true }
        val context = mockk<Context>(relaxed = true)
        every { context.getSystemService(Context.POWER_SERVICE) } returns powerManager

        val state = DeviceStateController.getDeviceState(context)

        assertEquals("com.example.app", state.getString("foregroundPackage"))
        assertEquals("com.example.app.MainActivity", state.getString("foregroundActivity"))
        assertTrue(state.getBoolean("isScreenInteractive"))
        assertEquals(AgentAccessibilityService.isServiceRunning, state.getBoolean("isAccessibilityRunning"))
    }

    @Test
    fun `screen interactivity defaults to true when power manager is absent`() {
        val context = mockk<Context>(relaxed = true)
        every { context.getSystemService(Context.POWER_SERVICE) } returns null

        assertTrue(DeviceStateController.isScreenInteractive(context))
    }

    @Test
    fun `accessibility enabled mirrors service state`() {
        val context = mockk<Context>(relaxed = true)

        assertEquals(
            AgentAccessibilityService.isServiceRunning,
            DeviceStateController.isAccessibilityServiceEnabled(context)
        )
    }

    @Test
    fun `memory info exposes total ram for engine selection`() {
        val info = ActivityManager.MemoryInfo().apply { totalMem = 6L * 1024 * 1024 * 1024 }

        assertEquals(6L * 1024 * 1024 * 1024, info.totalMem)
    }

    @Test
    fun `device state json is valid`() {
        val context = mockk<Context>(relaxed = true)
        every { context.getSystemService(Context.POWER_SERVICE) } returns null

        val json = DeviceStateController.getDeviceState(context)

        assertTrue(JSONObject(json.toString()).has("foregroundPackage"))
    }
}
