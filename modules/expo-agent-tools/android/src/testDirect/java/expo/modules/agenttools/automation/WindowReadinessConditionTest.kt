package expo.modules.agenttools.automation

import android.os.SystemClock
import expo.modules.agenttools.testing.AccessibilityStateTestHook
import io.mockk.every
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout

@DisplayName("WindowReadinessCondition event driven polling")
@Timeout(15)
class WindowReadinessConditionTest {

    private var clockMs = 10_000L

    @BeforeEach
    fun setUp() {
        AccessibilityStateTestHook.reset()
        mockkStatic(SystemClock::class)
        every { SystemClock.elapsedRealtime() } answers {
            clockMs.also { clockMs += 25L }
        }
    }

    @AfterEach
    fun tearDown() {
        AccessibilityStateTestHook.reset()
        unmockkAll()
    }

    @Test
    fun `already foreground package satisfies readiness immediately`() {
        AccessibilityStateTestHook.setForeground("com.example.app")

        val ready = WindowReadinessCondition.awaitReadiness(
            WindowReadinessCondition.Condition(expectedPackage = "com.example.app")
        )

        assertTrue(ready)
    }

    @Test
    fun `package comparison is case insensitive`() {
        AccessibilityStateTestHook.setForeground("com.Example.App")

        assertTrue(
            WindowReadinessCondition.awaitReadiness(
                WindowReadinessCondition.Condition(expectedPackage = "com.example.app")
            )
        )
    }

    @Test
    fun `readiness times out when the window never appears`() {
        AccessibilityStateTestHook.setForeground("com.other.app")

        val ready = WindowReadinessCondition.awaitReadiness(
            WindowReadinessCondition.Condition(
                expectedPackage = "com.example.app",
                timeoutMs = 80L,
                pollIntervalMs = 10L
            )
        )

        assertFalse(ready)
    }

    @Test
    fun `zero timeout never polls`() {
        AccessibilityStateTestHook.setForeground("com.other.app")

        assertFalse(
            WindowReadinessCondition.awaitReadiness(
                WindowReadinessCondition.Condition(expectedPackage = "com.example.app", timeoutMs = 0L)
            )
        )
    }

    @Test
    fun `missing expected element keeps the condition unsatisfied`() {
        AccessibilityStateTestHook.setForeground("com.example.app")

        val ready = WindowReadinessCondition.awaitReadiness(
            WindowReadinessCondition.Condition(
                expectedPackage = "com.example.app",
                expectedElementText = "Continue",
                timeoutMs = 100L,
                pollIntervalMs = 10L
            )
        )

        assertFalse(ready)
    }

    @Test
    fun `blank expected text behaves like no element requirement`() {
        AccessibilityStateTestHook.setForeground("com.example.app")

        assertTrue(
            WindowReadinessCondition.awaitReadiness(
                WindowReadinessCondition.Condition(
                    expectedPackage = "com.example.app",
                    expectedElementText = "   ",
                    timeoutMs = 50L
                )
            )
        )
    }

    @Test
    fun `condition defaults target a short bounded wait`() {
        val condition = WindowReadinessCondition.Condition(expectedPackage = "com.example.app")

        assertTrue(condition.timeoutMs in 1..10_000)
        assertTrue(condition.pollIntervalMs in 1..500)
    }
}
