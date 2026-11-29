package com.localagent.dictation

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Restores the Kyvanta Global Assistant foreground service & floating orb
 * after device reboot or app update without requiring MainActivity to open.
 */
class GlobalAssistantBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            Log.i("GlobalAssistantBoot", "Received $action — starting GlobalAssistantFGS if permitted")
            GlobalAssistantForegroundService.startIfPermitted(context.applicationContext)
        }
    }
}
