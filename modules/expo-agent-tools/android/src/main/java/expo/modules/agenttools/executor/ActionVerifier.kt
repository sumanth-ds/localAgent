package expo.modules.agenttools.executor

import android.os.SystemClock
import android.util.Log
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import expo.modules.agenttools.accessibility.ForegroundContext

object ActionVerifier {
    private const val TAG = "ActionVerifier"

    enum class VerificationOutcome {
        VERIFIED_COMPLETED,
        UNVERIFIABLE,
        OUTCOME_UNKNOWN
    }

    data class VerificationResult(
        val outcome: VerificationOutcome,
        val reason: String
    )

    fun verifyAppLaunchedWithOutcome(targetPackage: String, timeoutMs: Long = 1200L): VerificationResult {
        val bridge = AccessibilityBridgeProvider.bridge
        if (!bridge.isAvailable()) {
            return VerificationResult(
                outcome = VerificationOutcome.UNVERIFIABLE,
                reason = "Foreground package observation is unavailable on ${bridge.getDistributionProfile()}."
            )
        }

        val start = SystemClock.uptimeMillis()
        while (SystemClock.uptimeMillis() - start < timeoutMs) {
            when (val ctx = bridge.getForegroundContext()) {
                is ForegroundContext.Available -> {
                    if (ctx.packageName.equals(targetPackage, ignoreCase = true)) {
                        Log.d(TAG, "Verified package in foreground: ${ctx.packageName}")
                        return VerificationResult(
                            outcome = VerificationOutcome.VERIFIED_COMPLETED,
                            reason = "Observed ${ctx.packageName} in foreground."
                        )
                    }
                }
                is ForegroundContext.Unavailable -> Unit
            }
            try {
                Thread.sleep(80)
            } catch (_: InterruptedException) {
                break
            }
        }

        return VerificationResult(
            outcome = VerificationOutcome.OUTCOME_UNKNOWN,
            reason = "Target package '$targetPackage' was not observed in foreground within ${timeoutMs}ms."
        )
    }

    fun verifyAppLaunched(targetPackage: String, timeoutMs: Long = 1200L): Boolean {
        return verifyAppLaunchedWithOutcome(targetPackage, timeoutMs).outcome ==
            VerificationOutcome.VERIFIED_COMPLETED
    }
}
