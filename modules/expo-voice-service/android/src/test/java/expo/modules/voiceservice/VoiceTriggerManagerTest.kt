package expo.modules.voiceservice

import android.content.ContentResolver
import android.content.Context
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.content.pm.ServiceInfo
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("VoiceTriggerManager capability reporting")
class VoiceTriggerManagerTest {

    private fun packageManager(resolveInfos: List<ResolveInfo> = emptyList()): PackageManager {
        val manager = mockk<PackageManager>(relaxed = true)
        every { manager.queryIntentServices(any(), any<Int>()) } returns resolveInfos
        return manager
    }

    private fun context(resolveInfos: List<ResolveInfo> = emptyList()): Context {
        val ctx = mockk<Context>(relaxed = true)
        every { ctx.packageName } returns "com.localagent"
        every { ctx.contentResolver } returns mockk<ContentResolver>(relaxed = true)
        every { ctx.packageManager } returns packageManager(resolveInfos)
        every { ctx.getSystemService(Context.ROLE_SERVICE) } returns null
        return ctx
    }

    @Test
    fun `all documented trigger sources are reported`() {
        val capabilities = VoiceTriggerManager.getTriggerCapabilities(context())

        assertEquals(
            listOf("in_app_ptt", "notification_action", "assistant_role", "quick_settings_tile", "hardware_power_button"),
            capabilities.map { it.id }
        )
    }

    @Test
    fun `in-app push to talk and notification action are always available`() {
        val capabilities = VoiceTriggerManager.getTriggerCapabilities(context()).associateBy { it.id }

        assertTrue(capabilities.getValue("in_app_ptt").available)
        assertFalse(capabilities.getValue("in_app_ptt").requiresUserSetup)
        assertTrue(capabilities.getValue("notification_action").available)
        assertFalse(capabilities.getValue("notification_action").requiresUserSetup)
    }

    @Test
    fun `assistant role is unavailable until the user selects the app`() {
        val assistant = VoiceTriggerManager.getTriggerCapabilities(context())
            .first { it.id == "assistant_role" }

        assertFalse(assistant.available)
        assertTrue(assistant.requiresUserSetup)
        assertEquals("android.settings.VOICE_INPUT_SETTINGS", assistant.setupIntentAction)
    }

    @Test
    fun `quick settings tile requires user setup when not registered`() {
        val tile = VoiceTriggerManager.getTriggerCapabilities(context())
            .first { it.id == "quick_settings_tile" }

        assertFalse(tile.available)
        assertTrue(tile.requiresUserSetup)
    }

    @Test
    fun `power button interception tracks assistant role availability`() {
        val capabilities = VoiceTriggerManager.getTriggerCapabilities(context()).associateBy { it.id }

        assertEquals(
            capabilities.getValue("assistant_role").available,
            capabilities.getValue("hardware_power_button").available
        )
    }

    @Test
    fun `tile registration is detected through the package manager`() {
        val serviceInfo = ServiceInfo().apply { packageName = "com.localagent" }
        val resolveInfo = ResolveInfo().apply { this.serviceInfo = serviceInfo }

        val tile = VoiceTriggerManager.getTriggerCapabilities(context(listOf(resolveInfo)))
            .first { it.id == "quick_settings_tile" }

        assertTrue(tile.available)
    }

    @Test
    fun `trigger capability exposes optional setup metadata`() {
        val assistant = VoiceTriggerManager.getTriggerCapabilities(context())
            .first { it.id == "assistant_role" }

        assertEquals("Default Digital Assistant", assistant.name)
        assertTrue(assistant.description.contains("Default digital assistant"))
    }
}
