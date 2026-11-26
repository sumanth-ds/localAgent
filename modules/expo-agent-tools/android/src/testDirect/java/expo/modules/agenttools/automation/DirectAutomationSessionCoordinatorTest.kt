package expo.modules.agenttools.automation

import expo.modules.agenttools.accessibility.AgentAccessibilityService
import expo.modules.agenttools.testing.AccessibilityStateTestHook
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class DirectAutomationSessionCoordinatorTest {

    @BeforeEach
    fun setUp() {
        AutomationSessionCoordinator.clearAll()
        AccessibilityStateTestHook.reset()
        setServiceInstance(null)
    }

    @AfterEach
    fun tearDown() {
        AutomationSessionCoordinator.clearAll()
        AccessibilityStateTestHook.reset()
        setServiceInstance(null)
    }

    @Test
    fun `current foreground package mirrors the accessibility service when running`() {
        setServiceInstance(mockk(relaxed = true))
        AccessibilityStateTestHook.setForeground("com.example.foreground")

        assertEquals("com.example.foreground", AutomationSessionCoordinator.getCurrentForegroundPackage())
    }

    private fun setServiceInstance(service: AgentAccessibilityService?) {
        AgentAccessibilityService::class.java
            .getDeclaredField("instance")
            .apply { isAccessible = true }
            .set(null, service)
    }
}
