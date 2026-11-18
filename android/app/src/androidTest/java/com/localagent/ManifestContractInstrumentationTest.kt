package com.localagent

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * On-device verification of the merged manifest contract.
 *
 * These assertions run against the installed APK, so they prove that the voice
 * interaction, accessibility, download and updater components survive manifest
 * merging exactly as the product requires.
 */
@RunWith(AndroidJUnit4::class)
class ManifestContractInstrumentationTest {

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val packageManager: PackageManager = context.packageManager
    private val packageName: String = context.packageName

    private fun resolveService(componentClass: String): android.content.pm.ServiceInfo? {
        val intent = Intent().setComponent(ComponentName(packageName, componentClass))
        return packageManager.resolveService(intent, PackageManager.GET_META_DATA)?.serviceInfo
    }

    @Test
    fun launcherActivityIsExportedMainActivity() {
        val intent = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setPackage(packageName)

        val resolved = packageManager.resolveActivity(intent, 0)

        assertNotNull("No launcher activity resolved", resolved)
        assertEquals("$packageName.MainActivity", resolved!!.activityInfo.name)
        assertTrue(resolved.activityInfo.exported)
    }

    @Test
    fun assistIntentResolvesToAssistantActivity() {
        val intent = Intent(Intent.ACTION_ASSIST).setPackage(packageName)

        val resolved = packageManager.resolveActivity(intent, 0)

        assertNotNull("No activity handles ACTION_ASSIST", resolved)
        assertEquals("$packageName.AssistantActivity", resolved!!.activityInfo.name)
    }

    @Test
    fun voiceInteractionServiceIsDeclaredWithSystemBindingPermission() {
        val services = packageManager.queryIntentServices(
            Intent("android.service.voice.VoiceInteractionService").setPackage(packageName),
            PackageManager.GET_META_DATA
        )

        val service = services.firstOrNull {
            it.serviceInfo.name == "$packageName.voice.assistant.LocalVoiceInteractionService"
        }

        assertNotNull("VoiceInteractionService is not declared", service)
        assertEquals(
            "android.permission.BIND_VOICE_INTERACTION",
            service!!.serviceInfo.permission
        )
        assertTrue(service.serviceInfo.exported)
    }

    @Test
    fun accessibilityServiceRequiresTheSystemBindingPermission() {
        val services = packageManager.queryIntentServices(
            Intent("android.accessibilityservice.AccessibilityService").setPackage(packageName),
            PackageManager.GET_META_DATA
        )

        val service = services.firstOrNull {
            it.serviceInfo.name == "expo.modules.agenttools.accessibility.AgentAccessibilityService"
        }

        assertNotNull("Accessibility service is not declared", service)
        assertEquals(
            "android.permission.BIND_ACCESSIBILITY_SERVICE",
            service!!.serviceInfo.permission
        )
        assertNotNull("Accessibility service config metadata is missing", service.serviceInfo.metaData)
    }

    @Test
    fun notificationListenerServiceIsDeclared() {
        val services = packageManager.queryIntentServices(
            Intent("android.service.notification.NotificationListenerService").setPackage(packageName),
            PackageManager.GET_META_DATA
        )

        assertTrue(
            "Notification listener service is not declared",
            services.any {
                it.serviceInfo.name == "expo.modules.agenttools.AgentNotificationListener" &&
                    it.serviceInfo.permission == "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
            }
        )
    }

    @Test
    fun microphoneForegroundServiceIsPrivateAndTyped() {
        val info = resolveService("expo.modules.voiceservice.VoiceForegroundService")

        assertNotNull("Voice foreground service is not declared", info)
        assertFalse(info!!.exported)
        assertEquals(
            android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
            info.foregroundServiceType and android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
    }

    @Test
    fun downloadServiceIsPrivateAndTypedForDataSync() {
        val info = resolveService("expo.modules.backgrounddownloader.DownloadService")

        assertNotNull("Download service is not declared", info)
        assertFalse(info!!.exported)
        assertEquals(
            android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            info.foregroundServiceType and android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        )
    }

    @Test
    fun updaterFileProviderIsScopedToTheApplicationId() {
        val provider = packageManager.resolveContentProvider("$packageName.apkupdater", 0)

        assertNotNull("APK updater FileProvider is not declared", provider)
        assertFalse(provider!!.exported)
        assertTrue(provider.grantUriPermissions)
    }

    @Test
    fun requiredRuntimePermissionsAreMergedIntoTheManifest() {
        val declared = packageManager
            .getPackageInfo(packageName, PackageManager.GET_PERMISSIONS)
            .requestedPermissions
            .orEmpty()
            .toSet()

        listOf(
            android.Manifest.permission.RECORD_AUDIO,
            android.Manifest.permission.POST_NOTIFICATIONS,
            android.Manifest.permission.FOREGROUND_SERVICE,
            android.Manifest.permission.FOREGROUND_SERVICE_MICROPHONE,
            android.Manifest.permission.FOREGROUND_SERVICE_DATA_SYNC,
            android.Manifest.permission.WAKE_LOCK,
            android.Manifest.permission.SCHEDULE_EXACT_ALARM,
            android.Manifest.permission.USE_BIOMETRIC,
            android.Manifest.permission.KILL_BACKGROUND_PROCESSES,
            android.Manifest.permission.REQUEST_INSTALL_PACKAGES
        ).forEach { permission ->
            assertTrue("Missing declared permission: $permission", declared.contains(permission))
        }
    }

    @Test
    fun networkSecurityConfigForbidsCleartextTraffic() {
        val applicationInfo = packageManager.getApplicationInfo(packageName, 0)

        assertEquals(0, applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_USES_CLEARTEXT_TRAFFIC)
    }
}
