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
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * On-device verification of the flavor-specific merged manifest contract.
 */
@RunWith(AndroidJUnit4::class)
class ManifestContractInstrumentationTest {

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val packageManager: PackageManager = context.packageManager
    private val packageName: String = context.packageName
    private val isPlayFlavor: Boolean = BuildConfig.DISTRIBUTION_PROFILE == "play"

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
        assertEquals("com.localagent.MainActivity", resolved!!.activityInfo.name)
        assertTrue(resolved.activityInfo.exported)
    }

    @Test
    fun distributionCapabilityProviderMatchesFlavor() {
        val provider = packageManager.resolveContentProvider("$packageName.capability", 0)
        assertNotNull("Distribution capability provider is not declared", provider)
        assertFalse(provider!!.exported)
        val expectedClass = if (isPlayFlavor) {
            "com.localagent.distribution.PlayCapabilityProvider"
        } else {
            "com.localagent.distribution.DirectCapabilityProvider"
        }
        assertEquals(expectedClass, provider.name)
    }

    @Test
    fun accessibilityServiceFollowsDistributionPolicy() {
        val services = packageManager.queryIntentServices(
            Intent("android.accessibilityservice.AccessibilityService").setPackage(packageName),
            PackageManager.GET_META_DATA
        )

        val service = services.firstOrNull {
            it.serviceInfo.name == "expo.modules.agenttools.accessibility.AgentAccessibilityService"
        }

        if (isPlayFlavor) {
            assertNull("Play flavor must NOT declare AgentAccessibilityService", service)
        } else {
            assertNotNull("Direct flavor should declare AgentAccessibilityService", service)
            assertEquals(
                "android.permission.BIND_ACCESSIBILITY_SERVICE",
                service!!.serviceInfo.permission
            )
            assertNotNull("Accessibility service config metadata is missing", service.serviceInfo.metaData)
        }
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
    fun requiredRuntimePermissionsAndFlavorExclusionsAreEnforced() {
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
            android.Manifest.permission.SYSTEM_ALERT_WINDOW,
            android.Manifest.permission.WAKE_LOCK,
            android.Manifest.permission.SCHEDULE_EXACT_ALARM,
            android.Manifest.permission.USE_BIOMETRIC
        ).forEach { permission ->
            assertTrue("Missing declared permission: $permission", declared.contains(permission))
        }

        assertFalse("SEND_SMS must not be declared in V1", declared.contains(android.Manifest.permission.SEND_SMS))

        if (isPlayFlavor) {
            assertFalse("Play must not declare REQUEST_INSTALL_PACKAGES", declared.contains(android.Manifest.permission.REQUEST_INSTALL_PACKAGES))
            assertFalse("Play must not declare QUERY_ALL_PACKAGES", declared.contains(android.Manifest.permission.QUERY_ALL_PACKAGES))
            assertFalse("Play must not declare KILL_BACKGROUND_PROCESSES", declared.contains(android.Manifest.permission.KILL_BACKGROUND_PROCESSES))
        }
    }

    @Test
    fun networkSecurityConfigForbidsCleartextTraffic() {
        val applicationInfo = packageManager.getApplicationInfo(packageName, 0)

        assertEquals(0, applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_USES_CLEARTEXT_TRAFFIC)
    }
}
