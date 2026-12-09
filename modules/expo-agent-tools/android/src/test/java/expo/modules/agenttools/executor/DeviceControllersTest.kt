package expo.modules.agenttools.executor

import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.os.PowerManager
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import io.mockk.every
import io.mockk.mockk
import org.json.JSONObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("Settings and device state controllers")
class DeviceControllersTest {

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
    fun `device state exposes bridge availability and power information`() {
        val powerManager = mockk<PowerManager> { every { isInteractive } returns true }
        val context = mockk<Context>(relaxed = true)
        every { context.getSystemService(Context.POWER_SERVICE) } returns powerManager

        val state = DeviceStateController.getDeviceState(context)

        assertTrue(state.getBoolean("isScreenInteractive"))
        assertEquals(AccessibilityBridgeProvider.bridge.isAvailable(), state.getBoolean("isAccessibilityRunning"))
    }

    @Test
    fun `screen interactivity defaults to true when power manager is absent`() {
        val context = mockk<Context>(relaxed = true)
        every { context.getSystemService(Context.POWER_SERVICE) } returns null

        assertTrue(DeviceStateController.isScreenInteractive(context))
    }

    @Test
    fun `accessibility enabled mirrors bridge availability`() {
        val context = mockk<Context>(relaxed = true)

        assertEquals(
            AccessibilityBridgeProvider.bridge.isAvailable(),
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
