package expo.modules.agenttools.privilege

import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("PrivilegeGuard force-stop capability reporting")
class PrivilegeGuardTest {

    private fun context(dpm: DevicePolicyManager?): Context {
        val ctx = mockk<Context>(relaxed = true)
        every { ctx.packageName } returns "com.localagent"
        every { ctx.getSystemService(Context.DEVICE_POLICY_SERVICE) } returns dpm
        return ctx
    }

    private fun policyManager(deviceOwner: Boolean, profileOwner: Boolean): DevicePolicyManager =
        mockk<DevicePolicyManager> {
            every { isDeviceOwnerApp(any()) } returns deviceOwner
            every { isProfileOwnerApp(any()) } returns profileOwner
        }

    @Test
    fun `standard apps cannot force stop other packages`() {
        val result = PrivilegeGuard.checkForceStopCapability(
            context(policyManager(deviceOwner = false, profileOwner = false)),
            "com.example.target"
        )

        assertFalse(result.isPrivileged)
        assertFalse(result.canForceStop)
        assertNotNull(result.userExplanation)
        assertTrue(result.userExplanation!!.contains("force-stop"))
        assertNotNull(result.fallbackIntent)
    }

    @Test
    fun `device owner apps are privileged`() {
        val result = PrivilegeGuard.checkForceStopCapability(
            context(policyManager(deviceOwner = true, profileOwner = false)),
            "com.example.target"
        )

        assertTrue(result.isPrivileged)
        assertTrue(result.canForceStop)
        assertNull(result.userExplanation)
        assertNull(result.fallbackIntent)
    }

    @Test
    fun `profile owner apps are privileged`() {
        val result = PrivilegeGuard.checkForceStopCapability(
            context(policyManager(deviceOwner = false, profileOwner = true)),
            "com.example.target"
        )

        assertTrue(result.isPrivileged)
    }

    @Test
    fun `missing device policy service degrades safely`() {
        val result = PrivilegeGuard.checkForceStopCapability(context(null), "com.example.target")

        assertFalse(result.isPrivileged)
        assertFalse(result.canForceStop)
        assertNotNull(result.userExplanation)
    }

    @Test
    fun `privileged force stop requests a background process kill`() {
        val activityManager = mockk<ActivityManager>(relaxed = true)
        val ctx = mockk<Context>(relaxed = true)
        every { ctx.getSystemService(Context.ACTIVITY_SERVICE) } returns activityManager

        val stopped = PrivilegeGuard.executePrivilegedForceStop(ctx, "com.example.target")

        assertTrue(stopped)
        verify { activityManager.killBackgroundProcesses("com.example.target") }
    }

    @Test
    fun `force stop without an activity manager does not throw`() {
        val ctx = mockk<Context>(relaxed = true)
        every { ctx.getSystemService(Context.ACTIVITY_SERVICE) } returns null

        assertTrue(PrivilegeGuard.executePrivilegedForceStop(ctx, "com.example.target"))
    }
}
