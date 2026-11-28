package expo.modules.agenttools.executor

import android.content.Context
import android.content.Intent
import android.util.Log
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import expo.modules.agenttools.appresolver.AppResolver
import expo.modules.agenttools.privilege.PrivilegeGuard
import expo.modules.agenttools.automation.AutomationSessionCoordinator
import expo.modules.agenttools.policy.ActionPolicyEngine
import org.json.JSONArray
import org.json.JSONObject

object AndroidActionExecutor {
    private const val TAG = "AndroidActionExecutor"

    fun execute(context: Context, action: String, target: String?, paramsJson: String): String {
        val upperAction = action.trim().uppercase()
        val params = try {
            JSONObject(if (paramsJson.isBlank()) "{}" else paramsJson)
        } catch (_: Exception) {
            JSONObject()
        }

        Log.i(TAG, "Executing native action: $upperAction on target: $target")

        val resultJson = JSONObject().apply {
            put("action", upperAction)
            put("target", target ?: "")
        }

        // Subsystem 5: Deterministic Policy Engine Evaluation
        val policyEvaluation = ActionPolicyEngine.evaluate(upperAction, target)
        if (policyEvaluation.decision == ActionPolicyEngine.Decision.DENY) {
            resultJson.put("status", "error")
            resultJson.put("success", false)
            resultJson.put("message", policyEvaluation.reason)
            return resultJson.toString()
        }
        if (policyEvaluation.decision == ActionPolicyEngine.Decision.REQUIRE_PHYSICAL_CONFIRMATION &&
            !params.optBoolean("confirmed", false)) {
            val tx = AutomationSessionCoordinator.startTransaction(
                sessionId = params.optString("sessionId", "session_default"),
                action = upperAction,
                target = target
            )
            resultJson.put("status", "pending_confirmation")
            resultJson.put("success", false)
            resultJson.put("needsConfirmation", true)
            resultJson.put("transactionId", tx.transactionId)
            resultJson.put("riskTier", policyEvaluation.riskTier.name)
            resultJson.put("message", policyEvaluation.reason)
            return resultJson.toString()
        }

        when (upperAction) {
            "OPEN_APP", "LAUNCH_APP" -> {
                val query = target?.takeIf { it.isNotBlank() }
                    ?: params.optString("packageName").takeIf { it.isNotBlank() }
                    ?: params.optString("target").takeIf { it.isNotBlank() }
                    ?: params.optString("appName").takeIf { it.isNotBlank() }
                    ?: params.optString("name").takeIf { it.isNotBlank() }
                    ?: ""

                if (query.isBlank()) {
                    resultJson.put("status", "error")
                    resultJson.put("success", false)
                    resultJson.put("message", "Target application name not provided")
                    return resultJson.toString()
                }

                val resolveRes = AppResolver.resolveApp(context, query)
                if (!resolveRes.resolved || resolveRes.packageName == null) {
                    if (resolveRes.matchType == "AMBIGUOUS_CANDIDATES") {
                        resultJson.put("status", "error")
                        resultJson.put("success", false)
                        resultJson.put("needsDisambiguation", true)
                        resultJson.put("candidates", JSONArray(resolveRes.candidates))
                        resultJson.put("message", "Multiple apps matched '$query': ${resolveRes.candidates.joinToString(", ")}")
                        return resultJson.toString()
                    }
                    resultJson.put("status", "error")
                    resultJson.put("success", false)
                    resultJson.put("message", "$query isn't installed.")
                    return resultJson.toString()
                }

                val pkg = resolveRes.packageName
                val launchRes = AppLauncher.launchPackage(context, pkg)
                if (!launchRes.success) {
                    resultJson.put("status", "error")
                    resultJson.put("success", false)
                    resultJson.put("message", launchRes.message)
                    return resultJson.toString()
                }

                // Verify launch honestly via AccessibilityBridge if available
                val verification = ActionVerifier.verifyAppLaunchedWithOutcome(pkg, timeoutMs = 800L)
                val verified = verification.outcome == ActionVerifier.VerificationOutcome.VERIFIED_COMPLETED
                AutomationSessionCoordinator.recordForegroundPackage(pkg)
                resultJson.put("status", "success")
                resultJson.put("success", true)
                resultJson.put("packageName", pkg)
                resultJson.put("appLabel", resolveRes.label ?: query)
                resultJson.put("verified", verified)
                resultJson.put("evidenceLevel", if (verified) "VERIFIED_COMPLETED" else "HANDED_OFF")
                resultJson.put("verificationReason", verification.reason)
                resultJson.put("message", "Opening ${resolveRes.label ?: query}.")
            }

            "SWITCH_APP" -> {
                val query = target ?: params.optString("target", "")
                val resolveRes = AppResolver.resolveApp(context, query)
                if (resolveRes.resolved && resolveRes.packageName != null) {
                    val launchRes = AppLauncher.launchPackage(context, resolveRes.packageName)
                    resultJson.put("success", launchRes.success)
                    resultJson.put("message", "Switched to ${resolveRes.label}")
                } else {
                    val recentsOk = NavigationController.showRecents()
                    resultJson.put("success", recentsOk)
                    resultJson.put("message", "Showing recent apps")
                }
            }

            "BACK" -> {
                val ok = NavigationController.goBack()
                resultJson.put("success", ok)
                resultJson.put("message", if (ok) "Navigated back." else "Could not go back.")
            }

            "HOME" -> {
                val ok = NavigationController.goHome()
                resultJson.put("success", ok)
                resultJson.put("message", if (ok) "Went home." else "Could not go home.")
            }

            "RECENTS" -> {
                val ok = NavigationController.showRecents()
                resultJson.put("success", ok)
                resultJson.put("message", if (ok) "Showing recent apps." else "Could not open recents.")
            }

            "OPEN_SETTINGS" -> {
                val res = SettingsController.openSettings(context, "main")
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_APP_SETTINGS" -> {
                val pkg = target ?: params.optString("packageName", context.packageName)
                val res = SettingsController.openSettings(context, "app_settings", pkg)
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_NOTIFICATION_SETTINGS" -> {
                val pkg = target ?: if (params.has("packageName")) params.getString("packageName") else null
                val res = SettingsController.openSettings(context, "notification", pkg)
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_WIFI_SETTINGS" -> {
                val res = SettingsController.openSettings(context, "wifi")
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_BLUETOOTH_SETTINGS" -> {
                val res = SettingsController.openSettings(context, "bluetooth")
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_LOCATION_SETTINGS" -> {
                val res = SettingsController.openSettings(context, "location")
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_ACCESSIBILITY_SETTINGS" -> {
                val res = SettingsController.openSettings(context, "accessibility")
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "OPEN_PERMISSION_SETTINGS" -> {
                val res = SettingsController.openSettings(context, "permission", target)
                resultJson.put("success", res.success)
                resultJson.put("message", res.message)
            }

            "SHARE" -> {
                val text = params.optString("text", target ?: "")
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    putExtra(Intent.EXTRA_TEXT, text)
                    type = "text/plain"
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                val shareIntent = Intent.createChooser(sendIntent, null).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                context.startActivity(shareIntent)
                resultJson.put("success", true)
                resultJson.put("message", "Opened share sheet.")
            }

            "FORCE_STOP_APP" -> {
                val query = target ?: params.optString("target", "")
                val resolveRes = AppResolver.resolveApp(context, query)
                val pkg = resolveRes.packageName ?: query

                val cap = PrivilegeGuard.checkForceStopCapability(context, pkg)
                if (!cap.canForceStop) {
                    resultJson.put("success", false)
                    resultJson.put("privilegedRequired", true)
                    resultJson.put("message", cap.userExplanation)
                    if (cap.fallbackIntent != null) {
                        context.startActivity(cap.fallbackIntent)
                        resultJson.put("fallbackOpened", "App Settings")
                    }
                } else {
                    val killed = PrivilegeGuard.executePrivilegedForceStop(context, pkg)
                    resultJson.put("success", killed)
                    resultJson.put("message", if (killed) "Stopped $query." else "Failed to stop $query.")
                }
            }

            // UI Automation Actions (delegated to distribution-gated AccessibilityBridge)
            "UI_CLICK", "UI_TAP" -> {
                val elementTarget = target ?: params.optString("target", "")
                val bridgeRes = AccessibilityBridgeProvider.bridge.executeUiClick(elementTarget)
                resultJson.put("success", bridgeRes.success)
                resultJson.put("evidenceLevel", bridgeRes.evidenceLevel)
                bridgeRes.confidence?.let { resultJson.put("confidence", it) }
                bridgeRes.matchedNode?.let { resultJson.put("matchedNode", it) }
                bridgeRes.method?.let { resultJson.put("method", it) }
                if (bridgeRes.blockedByPolicy) {
                    resultJson.put("blockedByPolicy", true)
                    resultJson.put("status", "capability_denied")
                }
                resultJson.put("message", bridgeRes.message)
            }

            "UI_TYPE" -> {
                val text = params.optString("text", "")
                val elementTarget = target ?: params.optString("target", "")
                val bridgeRes = AccessibilityBridgeProvider.bridge.executeUiType(elementTarget, text)
                resultJson.put("success", bridgeRes.success)
                resultJson.put("evidenceLevel", bridgeRes.evidenceLevel)
                if (bridgeRes.blockedByPolicy) {
                    resultJson.put("blockedByPolicy", true)
                    resultJson.put("status", "capability_denied")
                }
                resultJson.put("message", bridgeRes.message)
            }

            "UI_SCROLL" -> {
                val direction = params.optString("direction", target ?: "down")
                val bridgeRes = AccessibilityBridgeProvider.bridge.executeUiScroll(direction)
                resultJson.put("success", bridgeRes.success)
                resultJson.put("evidenceLevel", bridgeRes.evidenceLevel)
                if (bridgeRes.blockedByPolicy) {
                    resultJson.put("blockedByPolicy", true)
                    resultJson.put("status", "capability_denied")
                }
                resultJson.put("message", bridgeRes.message)
            }

            "INSPECT_UI" -> {
                return AccessibilityBridgeProvider.bridge.inspectUiJson()
            }

            "EXTRACT_UI_LIST" -> {
                val maxItems = params.optInt("maxItems", 10)
                return AccessibilityBridgeProvider.bridge.extractListItemsJson(maxItems)
            }

            "UI_CLICK_NODE" -> {
                val nodeId = target ?: params.optString("nodeId", "")
                val bridgeRes = AccessibilityBridgeProvider.bridge.clickNodeById(nodeId)
                resultJson.put("success", bridgeRes.success)
                resultJson.put("evidenceLevel", bridgeRes.evidenceLevel)
                bridgeRes.method?.let { resultJson.put("method", it) }
                if (bridgeRes.blockedByPolicy) {
                    resultJson.put("blockedByPolicy", true)
                    resultJson.put("status", "capability_denied")
                }
                resultJson.put("message", bridgeRes.message)
            }

            "VERIFY_PLAYBACK" -> {
                val expectedPkg = target?.takeIf { it.isNotBlank() } ?: params.optString("packageName").takeIf { it.isNotBlank() }
                val timeoutMs = params.optLong("timeoutMs", 1500L)
                val bridgeRes = AccessibilityBridgeProvider.bridge.verifyMediaPlayback(expectedPkg, timeoutMs)
                resultJson.put("success", bridgeRes.success)
                resultJson.put("evidenceLevel", bridgeRes.evidenceLevel)
                if (bridgeRes.blockedByPolicy) {
                    resultJson.put("blockedByPolicy", true)
                    resultJson.put("status", "capability_denied")
                }
                resultJson.put("message", bridgeRes.message)
            }

            "RESOLVE_APP" -> {
                val query = target ?: params.optString("query", "")
                val res = AppResolver.resolveApp(context, query)
                resultJson.put("resolved", res.resolved)
                resultJson.put("packageName", res.packageName ?: "")
                resultJson.put("label", res.label ?: "")
                resultJson.put("matchType", res.matchType)
                resultJson.put("confidence", res.confidence)
                resultJson.put("candidates", JSONArray(res.candidates))
            }

            "GET_DEVICE_STATE" -> {
                return DeviceStateController.getDeviceState(context).toString()
            }

            else -> {
                resultJson.put("success", false)
                resultJson.put("message", "Unknown action: $upperAction")
            }
        }

        return resultJson.toString()
    }
}
