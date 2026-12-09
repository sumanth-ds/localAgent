package com.localagent

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle

class AssistantActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        val mainIntent = Intent(this, MainActivity::class.java).apply {
            action = Intent.ACTION_ASSIST
            putExtra("com.localagent.extra.ASSISTANT_INVOCATION", true)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        startActivity(mainIntent)
        finish()
    }
}
