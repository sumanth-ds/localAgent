package expo.modules.agenttools

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

class AgentNotificationListener : NotificationListenerService() {
    companion object {
        var instance: AgentNotificationListener? = null
        private val recentNotifications = mutableListOf<JSONObject>()

        fun isConnected(): Boolean {
            return instance != null
        }

        fun getActiveNotificationsList(): JSONArray {
            val array = JSONArray()
            val inst = instance
            if (inst != null) {
                try {
                    val activeSbns = inst.activeNotifications
                    if (activeSbns != null) {
                        for (sbn in activeSbns) {
                            val obj = sbnToJson(sbn)
                            if (obj != null) {
                                array.put(obj)
                            }
                        }
                    }
                } catch (_: Exception) {}
            }

            if (array.length() == 0) {
                synchronized(recentNotifications) {
                    for (obj in recentNotifications) {
                        array.put(obj)
                    }
                }
            }
            return array
        }

        private fun sbnToJson(sbn: StatusBarNotification): JSONObject? {
            val extras = sbn.notification.extras ?: return null
            val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
            val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
                ?: extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
                ?: ""
            val pkg = sbn.packageName ?: ""
            
            // Filter out self-notifications and system noise
            if (pkg == "com.localagent" || (title.isEmpty() && text.isEmpty())) {
                return null
            }

            return JSONObject().apply {
                put("packageName", pkg)
                put("title", title)
                put("text", text)
                put("timestamp", sbn.postTime)
                put("key", sbn.key)
                put("isOngoing", sbn.isOngoing)
            }
        }

        fun sendDirectReply(notificationKey: String, replyText: String): Boolean {
            val inst = instance ?: return false
            try {
                val active = inst.activeNotifications ?: return false
                for (sbn in active) {
                    if (sbn.key == notificationKey) {
                        val actions = sbn.notification.actions ?: continue
                        for (action in actions) {
                            val remoteInputs = action.remoteInputs ?: continue
                            for (remoteInput in remoteInputs) {
                                val intent = Intent()
                                val bundle = Bundle()
                                bundle.putCharSequence(remoteInput.resultKey, replyText)
                                RemoteInput.addResultsToIntent(arrayOf(remoteInput), intent, bundle)
                                action.actionIntent.send(inst, 0, intent)
                                return true
                            }
                        }
                    }
                }
            } catch (_: Exception) {}
            return false
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        instance = null
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        super.onNotificationPosted(sbn)
        sbn?.let {
            val obj = sbnToJson(it)
            if (obj != null) {
                synchronized(recentNotifications) {
                    recentNotifications.add(0, obj)
                    if (recentNotifications.size > 25) {
                        recentNotifications.removeAt(recentNotifications.size - 1)
                    }
                }
            }
        }
    }
}
