package expo.modules.agenttools

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.CallLog
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import expo.modules.agenttools.accessibility.ForegroundContext
import expo.modules.agenttools.appresolver.AppResolver
import expo.modules.agenttools.executor.AndroidActionExecutor
import expo.modules.agenttools.executor.PermissionController
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class ExpoAgentToolsModule : Module() {
    @Volatile
    private var currentTorchEnabled: Boolean? = null
    private var torchCallback: CameraManager.TorchCallback? = null
    private var primaryCameraId: String? = null

    override fun definition() = ModuleDefinition {
        Name("ExpoAgentTools")
        Events("onTorchStateChanged")

        OnCreate {
            val ctx = appContext.reactContext ?: return@OnCreate
            try {
                val camManager = ctx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return@OnCreate
                primaryCameraId = camManager.cameraIdList.firstOrNull()
                val cb = object : CameraManager.TorchCallback() {
                    override fun onTorchModeChanged(cameraId: String, enabled: Boolean) {
                        if (primaryCameraId == null || cameraId == primaryCameraId) {
                            currentTorchEnabled = enabled
                            try {
                                sendEvent("onTorchStateChanged", mapOf("torchEnabled" to enabled))
                            } catch (_: Exception) {}
                        }
                    }

                    override fun onTorchModeUnavailable(cameraId: String) {
                        if (primaryCameraId == null || cameraId == primaryCameraId) {
                            currentTorchEnabled = false
                            try {
                                sendEvent("onTorchStateChanged", mapOf("torchEnabled" to false))
                            } catch (_: Exception) {}
                        }
                    }
                }
                torchCallback = cb
                camManager.registerTorchCallback(cb, Handler(Looper.getMainLooper()))
            } catch (_: Exception) {}
        }

        OnDestroy {
            val ctx = appContext.reactContext
            val cb = torchCallback
            if (ctx != null && cb != null) {
                try {
                    val camManager = ctx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
                    camManager?.unregisterTorchCallback(cb)
                } catch (_: Exception) {}
            }
            torchCallback = null
        }

        AsyncFunction("executeTool") { toolName: String, paramsJson: String ->
            val context = appContext.reactContext ?: return@AsyncFunction "{\"error\": \"No Context\"}"
            val params = JSONObject(paramsJson)

            // Native Defense-in-depth: Block execution if biometric lock is active
            if (BiometricSecurityManager.isAppLocked) {
                return@AsyncFunction JSONObject().apply {
                    put("status", "error")
                    put("code", "APP_LOCKED")
                    put("message", "Application is locked with biometrics. Authenticate before executing device tools.")
                }.toString()
            }

            // Native Policy Engine Gatekeeper for communication and privileged tools
            if (toolName == "direct_call_with_speaker" || toolName == "send_sms_direct" || toolName == "reply_notification") {
                val actionName = when (toolName) {
                    "direct_call_with_speaker" -> "CALL_PHONE"
                    "send_sms_direct" -> "SEND_SMS"
                    "reply_notification" -> "REPLY_NOTIFICATION"
                    else -> toolName
                }
                val targetStr = params.optString("name", params.optString("phoneNumber", ""))
                val evaluation = expo.modules.agenttools.policy.ActionPolicyEngine.evaluate(actionName, targetStr)
                if (evaluation.decision == expo.modules.agenttools.policy.ActionPolicyEngine.Decision.REQUIRE_PHYSICAL_CONFIRMATION &&
                    !params.optBoolean("confirmed", false)) {
                    return@AsyncFunction JSONObject().apply {
                        put("status", "pending_confirmation")
                        put("needsConfirmation", true)
                        put("riskTier", evaluation.riskTier.name)
                        put("message", evaluation.reason)
                    }.toString()
                }
            }

            when (toolName) {
                "set_alarm" -> {
                    val hour = params.optInt("hour", 7)
                    val minutes = params.optInt("minutes", 0)
                    val message = params.optString("label", "AI Voice Alarm")

                    val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                        putExtra(AlarmClock.EXTRA_HOUR, hour)
                        putExtra(AlarmClock.EXTRA_MINUTES, minutes)
                        putExtra(AlarmClock.EXTRA_MESSAGE, message)
                        putExtra(AlarmClock.EXTRA_SKIP_UI, true)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }

                    context.startActivity(intent)
                    "{\"status\": \"success\", \"message\": \"Alarm set for $hour:$minutes\"}"
                }
                "get_battery" -> {
                    val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
                    val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                    val isCharging = bm.isCharging
                    "{\"status\": \"success\", \"batteryLevel\": $level, \"isCharging\": $isCharging}"
                }
                "set_volume" -> {
                    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                    val maximum = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                    val current = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                    val action = params.optString("action", "set")
                    val requested = if (params.has("value")) {
                        (params.optInt("value", 50) * maximum / 100.0).toInt()
                    } else when (action) {
                        "up" -> current + 1
                        "down" -> current - 1
                        "mute" -> 0
                        else -> current
                    }
                    val volume = requested.coerceIn(0, maximum)
                    audio.setStreamVolume(AudioManager.STREAM_MUSIC, volume, 0)
                    val percent = if (maximum == 0) 0 else volume * 100 / maximum
                    "{\"status\":\"success\",\"volumePercent\":$percent}"
                }
                "set_brightness" -> {
                    val value = params.optInt("value", 50).coerceIn(0, 100)
                    if (!Settings.System.canWrite(context)) {
                        val intent = Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS).apply {
                            data = Uri.parse("package:${context.packageName}")
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                        context.startActivity(intent)
                        "{\"status\":\"permission_required\",\"message\":\"Allow modify system settings, then retry brightness.\"}"
                    } else {
                        Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, value * 255 / 100)
                        "{\"status\":\"success\",\"brightnessPercent\":$value}"
                    }
                }
                "toggle_torch" -> {
                    val enable = params.optBoolean("enabled", params.optBoolean("enable", true))
                    try {
                        val camManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                        val cameraId = primaryCameraId ?: camManager.cameraIdList.firstOrNull()
                            ?: return@AsyncFunction "{\"status\":\"error\",\"message\":\"No camera flash is available on this device.\"}"
                        camManager.setTorchMode(cameraId, enable)
                        currentTorchEnabled = enable
                        "{\"status\": \"success\", \"torchEnabled\": $enable}"
                    } catch (e: Exception) {
                        "{\"status\": \"error\", \"message\": \"${e.message ?: "Failed to toggle flashlight"}\"}"
                    }
                }
                "get_torch_state" -> {
                    val known = currentTorchEnabled != null
                    val enabled = currentTorchEnabled ?: false
                    "{\"status\": \"success\", \"torchEnabled\": $enabled, \"known\": $known}"
                }
                "create_calendar_event" -> {
                    val title = params.optString("title", "AI Scheduled Event")
                    val description = params.optString("description", "")
                    val beginTime = params.optLong("beginTime", 0L)
                    if (beginTime <= System.currentTimeMillis()) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"A valid future event time is required.\"}"
                    }
                    val endTime = params.optLong("endTime", beginTime + 3600000)

                    val intent = Intent(Intent.ACTION_INSERT).apply {
                        data = CalendarContract.Events.CONTENT_URI
                        putExtra(CalendarContract.Events.TITLE, title)
                        putExtra(CalendarContract.Events.DESCRIPTION, description)
                        putExtra(CalendarContract.EXTRA_CUSTOM_APP_URI, "true")
                        putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, beginTime)
                        putExtra(CalendarContract.EXTRA_EVENT_END_TIME, endTime)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    context.startActivity(intent)
                    "{\"status\": \"success\", \"message\": \"Calendar event form opened: $title\"}"
                }
                "search_contacts" -> {
                    val rawQuery = params.optString("query", "").trim()
                    val contactsList = JSONArray()
                    try {
                        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
                        val projection = arrayOf(
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER
                        )
                        val selection = if (rawQuery.isNotEmpty()) {
                            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ? OR ${ContactsContract.CommonDataKinds.Phone.NUMBER} LIKE ?"
                        } else null
                        val selectionArgs = if (rawQuery.isNotEmpty()) arrayOf("%$rawQuery%", "%$rawQuery%") else null
                        val sortOrder = "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"

                        val cursor = context.contentResolver.query(uri, projection, selection, selectionArgs, sortOrder)
                        cursor?.use {
                            val nameIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                            val numIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                            val seenNumbers = HashSet<String>()
                            while (it.moveToNext() && contactsList.length() < 25) {
                                val name = if (nameIdx >= 0) it.getString(nameIdx) ?: "Contact" else "Contact"
                                val phone = if (numIdx >= 0) it.getString(numIdx) ?: "" else ""
                                val cleanNum = phone.replace(Regex("[^0-9]"), "")
                                if (cleanNum.isNotEmpty() && !seenNumbers.contains(cleanNum)) {
                                    seenNumbers.add(cleanNum)
                                    val c = JSONObject().apply {
                                        put("name", name)
                                        put("phone", phone)
                                    }
                                    contactsList.put(c)
                                }
                            }
                        }
                    } catch (e: Exception) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"${e.message}\", \"contacts\": []}"
                    }
                    "{\"status\": \"success\", \"contacts\": $contactsList}"
                }
                "search_smart_contact" -> {
                    val rawQuery = params.optString("query", "").trim()
                    val contactsList = JSONArray()
                    val candidateList = mutableListOf<JSONObject>()
                    val seenNumbers = HashSet<String>()

                    val hasContactsPerm = ContextCompat.checkSelfPermission(
                        context,
                        android.Manifest.permission.READ_CONTACTS
                    ) == PackageManager.PERMISSION_GRANTED

                    if (!hasContactsPerm) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"Contacts permission is required.\", \"contacts\": []}"
                    }

                    try {
                        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
                        val projection = arrayOf(
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER,
                            ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                            ContactsContract.CommonDataKinds.Phone.LOOKUP_KEY,
                            ContactsContract.CommonDataKinds.Phone.TYPE,
                            ContactsContract.CommonDataKinds.Phone.LABEL
                        )

                        val cursor = context.contentResolver.query(uri, projection, null, null, null)

                        data class ScoredContact(
                            val name: String,
                            val phone: String,
                            val contactId: Long,
                            val lookupKey: String,
                            val phoneType: String,
                            val phoneLabel: String,
                            val matchType: String,
                            var score: Int,
                            val lastCalledAt: Long? = null
                        )
                        val scoredList = mutableListOf<ScoredContact>()

                        cursor?.use {
                            val nameIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                            val numIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                            val idIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID)
                            val keyIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.LOOKUP_KEY)
                            val typeIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.TYPE)
                            val labelIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.LABEL)

                            while (it.moveToNext()) {
                                val name = if (nameIdx >= 0) it.getString(nameIdx) ?: "Contact" else "Contact"
                                val phone = if (numIdx >= 0) it.getString(numIdx) ?: "" else ""
                                val contactId = if (idIdx >= 0) it.getLong(idIdx) else -1L
                                val lookupKey = if (keyIdx >= 0) it.getString(keyIdx) ?: "" else ""
                                val rawPhoneType = if (typeIdx >= 0) it.getInt(typeIdx) else ContactsContract.CommonDataKinds.Phone.TYPE_OTHER
                                val customLabel = if (labelIdx >= 0) it.getString(labelIdx) ?: "" else ""
                                val phoneType = ContactsContract.CommonDataKinds.Phone.getTypeLabel(
                                    context.resources,
                                    rawPhoneType,
                                    customLabel
                                ).toString()

                                val cleanNum = phone.replace(Regex("[^0-9]"), "")
                                val dedupeKey = if (cleanNum.length >= 10) cleanNum.takeLast(10) else cleanNum
                                if (dedupeKey.isEmpty() || seenNumbers.contains(dedupeKey)) {
                                    continue
                                }
                                seenNumbers.add(dedupeKey)

                                if (rawQuery.isEmpty()) {
                                    val lastCalled = extractLastCalledAt(context, phone)
                                    scoredList.add(ScoredContact(name, phone, contactId, lookupKey, phoneType, customLabel, "all", 100, lastCalled))
                                    continue
                                }

                                val (score, matchType) = scoreContactMatch(name, rawQuery)

                                if (score >= 350) {
                                    scoredList.add(ScoredContact(name, phone, contactId, lookupKey, phoneType, customLabel, matchType, score))
                                }
                            }
                        }

                        // Disambiguate / Rank Multiple Matches via Call History
                        if (scoredList.size > 1) {
                            try {
                                val hasCallLogPerm = ContextCompat.checkSelfPermission(
                                    context,
                                    android.Manifest.permission.READ_CALL_LOG
                                ) == PackageManager.PERMISSION_GRANTED

                                if (hasCallLogPerm) {
                                    val callProj = arrayOf(CallLog.Calls.NUMBER, CallLog.Calls.DATE)
                                    val callCursor = context.contentResolver.query(
                                        CallLog.Calls.CONTENT_URI,
                                        callProj,
                                        null,
                                        null,
                                        "${CallLog.Calls.DATE} DESC LIMIT 50"
                                    )
                                    val callRank = mutableMapOf<String, Int>()
                                    var rank = 1
                                    callCursor?.use {
                                        val numberIdx = it.getColumnIndex(CallLog.Calls.NUMBER)
                                        while (it.moveToNext()) {
                                            val num = if (numberIdx >= 0) it.getString(numberIdx) ?: "" else ""
                                            val digits = num.replace(Regex("[^0-9]"), "")
                                            if (digits.length >= 7 && !callRank.containsKey(digits)) {
                                                callRank[digits] = rank++
                                            }
                                        }
                                    }

                                    for (item in scoredList) {
                                        val digits = item.phone.replace(Regex("[^0-9]"), "")
                                        val foundRank = callRank.entries.find { digits.endsWith(it.key) || it.key.endsWith(digits) }?.value
                                        if (foundRank != null) {
                                            val bonus = maxOf(0, 60 - foundRank)
                                            item.score += bonus
                                        }
                                    }
                                }
                            } catch (_: Exception) {}
                        }

                        scoredList.sortWith(
                            compareByDescending<ScoredContact> { it.score }
                                .thenByDescending { it.lastCalledAt ?: 0L }
                        )

                        for (item in scoredList.take(20)) {
                            val c = JSONObject().apply {
                                put("name", item.name)
                                put("phone", item.phone)
                                put("contactId", item.contactId)
                                put("lookupKey", item.lookupKey)
                                put("phoneType", item.phoneType)
                                put("phoneLabel", item.phoneLabel)
                                put("matchType", item.matchType)
                                put("score", item.score)
                            }
                            candidateList.add(c)
                            contactsList.put(c)
                        }
                    } catch (e: Exception) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"${e.message}\", \"contacts\": []}"
                    }

                    val bestMatch = if (candidateList.isNotEmpty()) candidateList[0] else null
                    val resObj = JSONObject().apply {
                        put("status", "success")
                        put("bestMatch", bestMatch)
                        put("contacts", contactsList)
                    }
                    resObj.toString()
                }
                "open_contact" -> {
                    val contactId = params.optLong("contactId", -1L)
                    val lookupKey = params.optString("lookupKey", "")
                    val phone = params.optString("phone", "").trim()
                    val name = params.optString("name", "").trim()

                    var uri: Uri? = null
                    if (contactId > 0 && lookupKey.isNotEmpty()) {
                        uri = ContactsContract.Contacts.getLookupUri(contactId, lookupKey)
                    } else if (contactId > 0) {
                        uri = ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI, contactId)
                    } else if (phone.isNotEmpty()) {
                        uri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(phone))
                    }

                    try {
                        if (uri != null) {
                            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                            }
                            context.startActivity(intent)
                            JSONObject().apply {
                                put("status", "success")
                                put("message", "Opened contact details for ${if (name.isNotEmpty()) name else "contact"}.")
                            }.toString()
                        } else {
                            val launchIntent = context.packageManager.getLaunchIntentForPackage("com.google.android.contacts")
                                ?: context.packageManager.getLaunchIntentForPackage("com.android.contacts")
                                ?: Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI).apply {
                                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                                }
                            launchIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
                            context.startActivity(launchIntent)
                            JSONObject().apply {
                                put("status", "success")
                                put("message", "Opened Contacts.")
                            }.toString()
                        }
                    } catch (e: Exception) {
                        JSONObject().apply {
                            put("status", "error")
                            put("message", "Failed to open contact: ${e.message}")
                        }.toString()
                    }
                }
                "direct_call_with_speaker" -> {
                    val phoneNumber = params.optString("phoneNumber", "").trim()
                    val contactName = params.optString("name", phoneNumber)
                    val enableSpeaker = params.optBoolean("speaker", true)

                    val cleanPhone = phoneNumber.replace(Regex("[^0-9+*#]"), "")
                    if (cleanPhone.isEmpty()) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"No valid phone number provided.\"}"
                    }

                    val hasCallPerm = ContextCompat.checkSelfPermission(
                        context,
                        android.Manifest.permission.CALL_PHONE
                    ) == PackageManager.PERMISSION_GRANTED

                    val callIntent = if (hasCallPerm) {
                        Intent(Intent.ACTION_CALL, Uri.parse("tel:$cleanPhone")).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                    } else {
                        Intent(Intent.ACTION_DIAL, Uri.parse("tel:$cleanPhone")).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                    }

                    try {
                        context.startActivity(callIntent)

                        if (enableSpeaker) {
                            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                            val mainHandler = Handler(Looper.getMainLooper())

                            // Multi-stage activation to ensure speakerphone latches onto the outgoing call session
                            mainHandler.postDelayed({
                                try {
                                    audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                                    audioManager.isSpeakerphoneOn = true
                                } catch (_: Exception) {}
                            }, 700)

                            mainHandler.postDelayed({
                                try {
                                    audioManager.isSpeakerphoneOn = true
                                } catch (_: Exception) {}
                            }, 2000)
                        }

                        JSONObject().apply {
                            put("status", if (hasCallPerm) "CALL_INITIATED" else "CALL_UI_OPENED")
                            put("message", if (hasCallPerm) "Call request started for $contactName." else "Phone dialer opened for $contactName.")
                            put("phone", cleanPhone)
                        }.toString()
                    } catch (e: Exception) {
                        JSONObject().apply {
                            put("status", "CALL_FAILED")
                            put("message", "Direct call failed: ${e.message}")
                        }.toString()
                    }
                }
                "send_sms_direct" -> {
                    val phoneNumber = params.optString("phoneNumber", "").trim()
                    val message = params.optString("message", "").trim()
                    val contactName = params.optString("name", phoneNumber)
                    val cleanPhone = phoneNumber.replace(Regex("[^0-9+]"), "")

                    if (cleanPhone.isEmpty()) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"No valid phone number provided for SMS.\"}"
                    }

                    val hasSmsPerm = ContextCompat.checkSelfPermission(
                        context,
                        android.Manifest.permission.SEND_SMS
                    ) == PackageManager.PERMISSION_GRANTED

                    if (hasSmsPerm) {
                        try {
                            val smsManager: SmsManager = try {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                                    val defaultSubId = SubscriptionManager.getDefaultSmsSubscriptionId()
                                    if (defaultSubId != SubscriptionManager.INVALID_SUBSCRIPTION_ID) {
                                        val sm = context.getSystemService(SmsManager::class.java)
                                        sm?.createForSubscriptionId(defaultSubId) ?: SmsManager.getDefault()
                                    } else {
                                        @Suppress("DEPRECATION")
                                        SmsManager.getDefault()
                                    }
                                } else {
                                    @Suppress("DEPRECATION")
                                    SmsManager.getDefault()
                                }
                            } catch (_: Exception) {
                                @Suppress("DEPRECATION")
                                SmsManager.getDefault()
                            }

                            val sentPendingIntent = PendingIntent.getBroadcast(
                                context,
                                0,
                                Intent("com.localagent.SMS_SENT"),
                                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                            )

                            val parts = smsManager.divideMessage(message)
                            if (parts.size > 1) {
                                val sentIntents = ArrayList<PendingIntent>()
                                for (i in parts.indices) {
                                    sentIntents.add(sentPendingIntent)
                                }
                                smsManager.sendMultipartTextMessage(cleanPhone, null, parts, sentIntents, null)
                            } else {
                                smsManager.sendTextMessage(cleanPhone, null, message, sentPendingIntent, null)
                            }
                            Log.i("ExpoAgentTools", "SMS sent directly to $cleanPhone")
                            "{\"status\": \"success\", \"message\": \"SMS sent directly to $contactName ($cleanPhone).\", \"phone\": \"$cleanPhone\", \"directSent\": true}"
                        } catch (e: Exception) {
                            Log.e("ExpoAgentTools", "Direct SMS failed: ${e.message}", e)
                            "{\"status\": \"error\", \"message\": \"Direct SMS delivery failed: ${e.message}\", \"phone\": \"$cleanPhone\"}"
                        }
                    } else {
                        // Open default SMS app prefilled with recipient and message only when permission is not granted
                        val smsIntent = Intent(Intent.ACTION_SENDTO).apply {
                            data = Uri.parse("smsto:$cleanPhone")
                            putExtra("sms_body", message)
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                        context.startActivity(smsIntent)
                        "{\"status\": \"success\", \"message\": \"Opened SMS composer for $contactName ($cleanPhone).\", \"phone\": \"$cleanPhone\"}"
                    }
                }
                "compose_email" -> {
                    val recipient = params.optString("to", "").trim()
                    val subject = params.optString("subject", "")
                    val body = params.optString("body", "")
                    if (recipient.isEmpty()) {
                        return@AsyncFunction JSONObject().apply {
                            put("status", "error")
                            put("message", "A recipient email address is required.")
                        }.toString()
                    }
                    try {
                        val emailIntent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")).apply {
                            putExtra(Intent.EXTRA_EMAIL, arrayOf(recipient))
                            putExtra(Intent.EXTRA_SUBJECT, subject)
                            putExtra(Intent.EXTRA_TEXT, body)
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                        context.startActivity(emailIntent)
                        JSONObject().apply {
                            put("status", "success")
                            put("message", "Email draft opened in your email app. Review it before sending; nothing was sent.")
                        }.toString()
                    } catch (e: Exception) {
                        JSONObject().apply {
                            put("status", "error")
                            put("message", "Could not open an email draft: ${e.message ?: "No compatible email app is installed."}")
                        }.toString()
                    }
                }
                "search_files" -> {
                    val query = params.optString("query", "").trim()
                    val fileType = params.optString("fileType", "").lowercase().trim()
                    val filesList = JSONArray()
                    val seenPaths = HashSet<String>()
                    val candidateFiles = mutableListOf<JSONObject>()

                    val mediaUri = MediaStore.Files.getContentUri("external")
                    val projection = arrayOf(
                        MediaStore.Files.FileColumns.DISPLAY_NAME,
                        MediaStore.Files.FileColumns.DATA,
                        MediaStore.Files.FileColumns.SIZE,
                        MediaStore.Files.FileColumns.DATE_MODIFIED
                    )

                    // ─── Step 1: Exact Name Match First ───
                    if (query.isNotEmpty()) {
                        try {
                            val exactSelection = "${MediaStore.Files.FileColumns.DISPLAY_NAME} = ? OR ${MediaStore.Files.FileColumns.DISPLAY_NAME} LIKE ?"
                            val exactArgs = arrayOf(query, "$query.%")
                            val exactCursor = context.contentResolver.query(
                                mediaUri,
                                projection,
                                exactSelection,
                                exactArgs,
                                "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC"
                            )
                            exactCursor?.use {
                                val nameIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
                                val pathIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATA)
                                val sizeIdx = it.getColumnIndex(MediaStore.Files.FileColumns.SIZE)
                                val dateIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATE_MODIFIED)
                                while (it.moveToNext()) {
                                    val path = if (pathIdx >= 0) it.getString(pathIdx) ?: "" else ""
                                    if (path.isNotEmpty() && !seenPaths.contains(path)) {
                                        seenPaths.add(path)
                                        val item = JSONObject().apply {
                                            put("name", if (nameIdx >= 0) it.getString(nameIdx) ?: "" else "")
                                            put("path", path)
                                            put("sizeBytes", if (sizeIdx >= 0) it.getLong(sizeIdx) else 0L)
                                            put("dateModified", if (dateIdx >= 0) it.getLong(dateIdx) else 0L)
                                            put("matchType", "exact")
                                        }
                                        candidateFiles.add(item)
                                    }
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    // ─── Step 2: Partial Match if no exact match ───
                    if (candidateFiles.isEmpty()) {
                        try {
                            val selection = if (query.isNotEmpty()) "${MediaStore.Files.FileColumns.DISPLAY_NAME} LIKE ?" else null
                            val args = if (query.isNotEmpty()) arrayOf("%$query%") else null
                            val sortOrder = "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC"
                            val cursor = context.contentResolver.query(mediaUri, projection, selection, args, sortOrder)
                            cursor?.use {
                                val nameIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
                                val pathIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATA)
                                val sizeIdx = it.getColumnIndex(MediaStore.Files.FileColumns.SIZE)
                                val dateIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATE_MODIFIED)
                                while (it.moveToNext() && candidateFiles.size < 20) {
                                    val path = if (pathIdx >= 0) it.getString(pathIdx) ?: "" else ""
                                    if (path.isNotEmpty() && !seenPaths.contains(path)) {
                                        seenPaths.add(path)
                                        val item = JSONObject().apply {
                                            put("name", if (nameIdx >= 0) it.getString(nameIdx) ?: "" else "")
                                            put("path", path)
                                            put("sizeBytes", if (sizeIdx >= 0) it.getLong(sizeIdx) else 0L)
                                            put("dateModified", if (dateIdx >= 0) it.getLong(dateIdx) else 0L)
                                            put("matchType", "partial")
                                        }
                                        candidateFiles.add(item)
                                    }
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    // ─── Step 3: Fallback recent files if query empty ───
                    if (candidateFiles.isEmpty() && query.isEmpty()) {
                        try {
                            val cursor = context.contentResolver.query(
                                mediaUri,
                                projection,
                                null,
                                null,
                                "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC LIMIT 30"
                            )
                            cursor?.use {
                                val nameIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
                                val pathIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATA)
                                val sizeIdx = it.getColumnIndex(MediaStore.Files.FileColumns.SIZE)
                                val dateIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATE_MODIFIED)
                                while (it.moveToNext()) {
                                    val path = if (pathIdx >= 0) it.getString(pathIdx) ?: "" else ""
                                    if (path.isNotEmpty() && !seenPaths.contains(path)) {
                                        seenPaths.add(path)
                                        val item = JSONObject().apply {
                                            put("name", if (nameIdx >= 0) it.getString(nameIdx) ?: "" else "")
                                            put("path", path)
                                            put("sizeBytes", if (sizeIdx >= 0) it.getLong(sizeIdx) else 0L)
                                            put("dateModified", if (dateIdx >= 0) it.getLong(dateIdx) else 0L)
                                        }
                                        candidateFiles.add(item)
                                    }
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    candidateFiles.forEach { filesList.put(it) }
                    val bestMatch = if (candidateFiles.isNotEmpty()) candidateFiles[0] else null

                    val resObj = JSONObject().apply {
                        put("status", "success")
                        put("bestMatch", bestMatch)
                        put("files", filesList)
                    }
                    resObj.toString()
                }
                "open_settings" -> {
                    val settingType = params.optString("type", params.optString("setting", "main"))
                    val intent = when (settingType) {
                        "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
                        "hotspot" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
                        "mobile_data" -> Intent(Settings.ACTION_DATA_ROAMING_SETTINGS)
                        "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
                        "location" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
                        "sound" -> Intent(Settings.ACTION_SOUND_SETTINGS)
                        "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
                        "application" -> Intent(Settings.ACTION_APPLICATION_SETTINGS)
                        "date" -> Intent(Settings.ACTION_DATE_SETTINGS)
                        "network" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
                        else -> Intent(Settings.ACTION_SETTINGS)
                    }.apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    context.startActivity(intent)
                    "{\"status\": \"success\", \"message\": \"Opened $settingType settings\"}"
                }
                "is_app_installed" -> {
                    val packageName = params.optString("packageName", "")
                    val isInstalled = try {
                        context.packageManager.getPackageInfo(packageName, 0)
                        true
                    } catch (e: PackageManager.NameNotFoundException) {
                        false
                    }
                    "{\"status\": \"success\", \"installed\": $isInstalled, \"packageName\": \"$packageName\"}"
                }
                "get_notifications" -> {
                    val arr = AgentNotificationListener.getActiveNotificationsList()
                    "{\"status\": \"success\", \"notifications\": $arr}"
                }
                "reply_notification" -> {
                    val notifKey = params.optString("key", "")
                    val replyText = params.optString("replyText", "")
                    val success = AgentNotificationListener.sendDirectReply(notifKey, replyText)
                    "{\"status\": \"${if (success) "success" else "error"}\", \"message\": \"${if (success) "Replied to notification" else "Failed to reply or notification expired"}\"}"
                }
                "open_app" -> {
                    val query = params.optString("target", "").takeIf { it.isNotBlank() }
                        ?: params.optString("packageName", "").takeIf { it.isNotBlank() }
                        ?: params.optString("appName", "").takeIf { it.isNotBlank() }
                        ?: params.optString("name", "").takeIf { it.isNotBlank() }
                        ?: ""
                    AndroidActionExecutor.execute(context, "OPEN_APP", query, paramsJson)
                }
                "play_wake_chime" -> {
                    try {
                        val toneGen = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 85)
                        toneGen.startTone(ToneGenerator.TONE_PROP_BEEP2, 180)
                        Handler(Looper.getMainLooper()).postDelayed({
                            try { toneGen.release() } catch (_: Exception) {}
                        }, 300)
                        "{\"status\": \"success\"}"
                    } catch (e: Exception) {
                        "{\"status\": \"error\", \"message\": \"${e.message}\"}"
                    }
                }
                else -> {
                    "{\"status\": \"error\", \"message\": \"Unknown native tool: $toolName\"}"
                }
            }
        }

        Function("getAvailableTools") {
            listOf(
                "set_alarm",
                "set_volume",
                "set_brightness",
                "get_battery",
                "toggle_torch",
                "get_torch_state",
                "create_calendar_event",
                "search_contacts",
                "search_smart_contact",
                "open_contact",
                "direct_call_with_speaker",
                "send_sms_direct",
                "compose_email",
                "search_files",
                "open_settings",
                "is_app_installed",
                "get_notifications",
                "reply_notification",
                "open_app",
                "play_wake_chime"
            )
        }

        AsyncFunction("recognizeText") { uriString: String, promise: expo.modules.kotlin.Promise ->
            val context = appContext.reactContext
            if (context == null) {
                promise.resolve(ocrFailure("Android context is unavailable.", "NO_CONTEXT"))
                return@AsyncFunction
            }
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            try {
                recognizer.process(InputImage.fromFilePath(context, Uri.parse(uriString)))
                    .addOnSuccessListener { result ->
                        recognizer.close()
                        promise.resolve(JSONObject().apply {
                            put("success", true)
                            put("text", result.text.take(12000))
                        }.toString())
                    }
                    .addOnFailureListener { error ->
                        recognizer.close()
                        promise.resolve(ocrFailure(error.message ?: "Could not recognize text in this image."))
                    }
            } catch (error: Exception) {
                recognizer.close()
                promise.resolve(ocrFailure(error.message ?: "Could not read the selected image."))
            }
        }

        AsyncFunction("recognizePdfText") { uriString: String, promise: expo.modules.kotlin.Promise ->
            val context = appContext.reactContext
            if (context == null) {
                promise.resolve(ocrFailure("Android context is unavailable.", "NO_CONTEXT"))
                return@AsyncFunction
            }
            val descriptor: ParcelFileDescriptor
            val renderer: PdfRenderer
            try {
                descriptor = context.contentResolver.openFileDescriptor(Uri.parse(uriString), "r")
                    ?: throw IllegalArgumentException("The selected PDF could not be opened.")
                renderer = PdfRenderer(descriptor)
            } catch (error: Exception) {
                promise.resolve(ocrFailure(error.message ?: "Could not open this PDF.", "PDF_OPEN_FAILED"))
                return@AsyncFunction
            }

            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            val output = StringBuilder()
            val totalPages = renderer.pageCount
            val maxPages = minOf(totalPages, 10)
            var pageIndex = 0
            val closeResources = {
                recognizer.close()
                renderer.close()
                descriptor.close()
            }
            val finish: (Boolean, String?) -> Unit = { success, error ->
                closeResources()
                promise.resolve(JSONObject().apply {
                    put("success", success)
                    if (success) {
                        put("text", output.toString().take(12000))
                        put("pagesProcessed", pageIndex)
                        put("pageLimitReached", totalPages > maxPages)
                    } else {
                        put("error", "OCR_FAILED")
                        put("message", error ?: "Could not recognize text in this PDF.")
                    }
                }.toString())
            }
            lateinit var processNextPage: () -> Unit
            processNextPage = {
                if (pageIndex >= maxPages || output.length >= 12000) {
                    finish(true, null)
                } else {
                    var bitmap: Bitmap? = null
                    try {
                        val page = renderer.openPage(pageIndex)
                        val renderedPage = try {
                            val width = (page.width * 2).coerceAtMost(2400)
                            val height = (page.height * 2).coerceAtMost(3200)
                            Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { bitmap = it }
                                .also { page.render(it, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
                        } finally {
                            page.close()
                        }
                        pageIndex += 1
                        recognizer.process(InputImage.fromBitmap(renderedPage, 0))
                            .addOnSuccessListener { result ->
                                renderedPage.recycle()
                                if (output.isNotEmpty()) output.append('\n')
                                output.append(result.text)
                                processNextPage()
                            }
                            .addOnFailureListener { error ->
                                renderedPage.recycle()
                                finish(false, error.message)
                            }
                    } catch (error: Exception) {
                        bitmap?.recycle()
                        finish(false, error.message)
                    }
                }

            }
            processNextPage()
        }

        Function("getNetworkTrafficStats") {
            val context = appContext.reactContext
                ?: return@Function JSONObject().apply {
                    put("supported", false)
                    put("scope", "unavailable")
                }.toString()
            try {
                val uid = context.applicationInfo.uid
                val rxBytes = android.net.TrafficStats.getUidRxBytes(uid)
                val txBytes = android.net.TrafficStats.getUidTxBytes(uid)
                // TrafficStats returns -1 when not supported by kernel or permissions
                val supported = rxBytes != android.net.TrafficStats.UNSUPPORTED.toLong() && 
                              txBytes != android.net.TrafficStats.UNSUPPORTED.toLong()
                JSONObject().apply {
                    put("supported", supported)
                    put("rxBytes", if (supported && rxBytes >= 0) rxBytes else JSONObject.NULL)
                    put("txBytes", if (supported && txBytes >= 0) txBytes else JSONObject.NULL)
                    put("totalBytes", if (supported && txBytes >= 0 && rxBytes >= 0) rxBytes + txBytes else JSONObject.NULL)
                    put("scope", if (supported) "app_uid_since_boot" else "unavailable")
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("supported", false)
                    put("scope", "error: ${e.message}")
                }.toString()
            }
        }

        AsyncFunction("canAuthenticate") {
            val context = appContext.reactContext ?: return@AsyncFunction "{\"status\": \"no_context\"}"
            BiometricSecurityManager.canAuthenticate(context)
        }

        AsyncFunction("authenticate") { paramsJson: String, promise: expo.modules.kotlin.Promise ->
            val activity = appContext.currentActivity as? androidx.fragment.app.FragmentActivity
            if (activity == null) {
                promise.resolve("{\"success\": false, \"error\": \"no_activity\", \"message\": \"Host activity is unavailable\"}")
                return@AsyncFunction
            }
            val params = org.json.JSONObject(paramsJson)
            val title = params.optString("title", "Biometric Authentication")
            val subtitle = params.optString("subtitle", "")
            val description = params.optString("description", "Confirm your identity with fingerprint or face")
            val allowDeviceCredential = params.optBoolean("allowDeviceCredentialFallback", false)

            BiometricSecurityManager.authenticate(activity, title, subtitle, description, allowDeviceCredential) { resultJson ->
                promise.resolve(resultJson)
            }
        }

        Function("setAppSwitcherProtection") { enabled: Boolean ->
            BiometricSecurityManager.setAppSwitcherProtection(appContext.currentActivity, enabled)
        }

        Function("setAppLocked") { isLocked: Boolean ->
            BiometricSecurityManager.isAppLocked = isLocked
        }

        Function("isAppLocked") {
            BiometricSecurityManager.isAppLocked
        }

        Function("isKeyInvalidated") {
            BiometricSecurityManager.isKeyInvalidated()
        }

        Function("resetKeystoreKey") {
            BiometricSecurityManager.resetKeystoreKey()
        }

        Function("encryptWithKeystore") { plaintext: String ->
            BiometricSecurityManager.encryptData(plaintext)
        }

        Function("decryptWithKeystore") { ivBase64: String, ciphertextBase64: String ->
            BiometricSecurityManager.decryptData(ivBase64, ciphertextBase64)
        }

        Function("getSecurityReport") {
            val context = appContext.reactContext ?: return@Function "{}"
            expo.modules.agenttools.security.SecurityCheckManager.getSecurityReport(context)
        }

        Function("restartApp") {
            val context = appContext.reactContext ?: return@Function false
            val packageManager = context.packageManager
            val intent = packageManager.getLaunchIntentForPackage(context.packageName)
            val componentName = intent?.component
            if (componentName != null) {
                val restartIntent = Intent.makeRestartActivityTask(componentName)
                context.startActivity(restartIntent)
                Runtime.getRuntime().exit(0)
                true
            } else {
                false
            }
        }

        AsyncFunction("executeDeviceAction") { action: String, target: String?, paramsJson: String? ->
            val context = appContext.reactContext ?: return@AsyncFunction "{\"success\": false, \"message\": \"No Context\"}"
            AndroidActionExecutor.execute(context, action, target, paramsJson ?: "{}")
        }

        Function("inspectUI") {
            AccessibilityBridgeProvider.bridge.inspectUiJson()
        }

        Function("resolveApp") { query: String ->
            val context = appContext.reactContext ?: return@Function "{}"
            val res = AppResolver.resolveApp(context, query)
            JSONObject().apply {
                put("resolved", res.resolved)
                put("packageName", res.packageName)
                put("label", res.label)
                put("matchType", res.matchType)
                put("confidence", res.confidence)
                put("candidates", JSONArray(res.candidates))
            }.toString()
        }

        Function("getDeviceAutomationStatus") {
            val context = appContext.reactContext ?: return@Function "{}"
            val perms = PermissionController.checkDeviceAutomationPermissions(context)
            val bridge = AccessibilityBridgeProvider.bridge
            val fgPkg = (bridge.getForegroundContext() as? ForegroundContext.Available)?.packageName ?: ""
            JSONObject().apply {
                put("distributionProfile", bridge.getDistributionProfile())
                put("accessibilityServiceRunning", bridge.isAvailable())
                put("foregroundPackage", fgPkg)
                put("canDrawOverlays", perms.optBoolean("canDrawOverlays", false))
            }.toString()
        }

        Function("evaluateActionPolicy") { action: String, target: String? ->
            val evaluation = expo.modules.agenttools.policy.ActionPolicyEngine.evaluate(action, target)
            org.json.JSONObject().apply {
                put("action", evaluation.action)
                put("riskTier", evaluation.riskTier.name)
                put("decision", evaluation.decision.name)
                put("reason", evaluation.reason)
            }.toString()
        }

        Function("validateConfirmation") { utterance: String, transactionId: String ->
            expo.modules.agenttools.policy.ActionPolicyEngine.validateConfirmation(utterance, transactionId)
        }

        Function("issueConfirmationChallenge") { payloadJson: String ->
            val obj = JSONObject(payloadJson)
            val record = expo.modules.agenttools.policy.ConfirmationAuthority.issueChallenge(
                requestId = obj.optString("requestId", ""),
                taskId = obj.optString("taskId", ""),
                app = obj.optString("app", ""),
                packageName = obj.optString("packageName", ""),
                operation = obj.optString("operation", ""),
                target = obj.optString("target", ""),
                parametersJson = obj.optString("parametersJson", "{}"),
                ttlMs = obj.optLong("ttlMs", 120_000L)
            )
            JSONObject().apply {
                put("confirmationId", record.confirmationId)
                put("requestId", record.requestId)
                put("taskId", record.taskId)
                put("actionHash", record.actionHash)
                put("nonce", record.nonce)
                put("expiresAt", record.expiresAt)
            }.toString()
        }

        Function("consumeConfirmationChallenge") { confirmationId: String, expectedActionHash: String? ->
            val res = expo.modules.agenttools.policy.ConfirmationAuthority.consumeChallenge(
                confirmationId = confirmationId,
                expectedActionHash = expectedActionHash
            )
            JSONObject().apply {
                put("valid", res.valid)
                put("state", res.state?.name)
                put("reason", res.reason)
            }.toString()
        }

        Function("revokeTaskConfirmations") { taskId: String ->
            expo.modules.agenttools.policy.ConfirmationAuthority.revokeForTask(taskId)
        }

        Function("cancelAutomationTransaction") { transactionId: String, reason: String? ->
            expo.modules.agenttools.automation.AutomationSessionCoordinator.cancelTransaction(
                transactionId,
                reason ?: "User cancelled"
            )
            true
        }

        Function("openAccessibilitySettings") {
            val context = appContext.reactContext ?: return@Function false
            PermissionController.openAccessibilitySettings(context)
        }
    }
}

private fun ocrFailure(message: String, error: String = "OCR_FAILED"): String =
    JSONObject().apply {
        put("success", false)
        put("error", error)
        put("message", message)
    }.toString()
private fun normalizeContactText(str: String): String {
    return str.lowercase()
        .replace(Regex("[^a-z0-9\\s]"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
}

private fun scoreContactMatch(name: String, rawQuery: String): Pair<Int, String> {
    val qNorm = normalizeContactText(rawQuery).replace(Regex("^(?:my|to)\\s+"), "").trim()
    if (qNorm.isEmpty()) return 0 to "none"

    val nameNorm = normalizeContactText(name)
    if (nameNorm.isEmpty()) return 0 to "none"

    val qCollapsed = qNorm.replace(" ", "")
    val nameCollapsed = nameNorm.replace(" ", "")
    val qPhone = phoneticContactKey(qNorm)
    val namePhone = phoneticContactKey(nameNorm)

    if (nameNorm == qNorm) return 1000 to "exact"
    if (nameCollapsed == qCollapsed) return 970 to "exact"
    if (namePhone.isNotEmpty() && namePhone == qPhone) return 950 to "phonetic"
    if (nameNorm.startsWith(qNorm)) return 900 to "prefix"

    val tokens = nameNorm.split(" ").filter { it.isNotEmpty() }
    val qTokens = qNorm.split(" ").filter { it.isNotEmpty() }

    if (qTokens.size == 1) {
        if (tokens.isNotEmpty() && tokens[0] == qNorm) return 880 to "token"
        if (tokens.isNotEmpty() && phoneticContactKey(tokens[0]) == qPhone) return 850 to "phonetic_token"
        if (tokens.any { it == qNorm }) return 820 to "token"
        if (tokens.isNotEmpty() && tokens[0].startsWith(qNorm)) return 800 to "prefix_token"
        if (tokens.any { phoneticContactKey(it) == qPhone }) return 780 to "phonetic_token"
        if (tokens.any { it.startsWith(qNorm) }) return 700 to "prefix_token"

        if (qNorm.length >= 3) {
            var minTextDist = 99
            var minPhoneDist = 99
            var isFirstText = false
            var isFirstPhone = false
            for ((i, t) in tokens.withIndex()) {
                val d = levenshteinDistance(t, qNorm)
                if (d < minTextDist) {
                    minTextDist = d
                    isFirstText = (i == 0)
                }
                if (qPhone.isNotEmpty()) {
                    val dp = levenshteinDistance(phoneticContactKey(t), qPhone)
                    if (dp < minPhoneDist) {
                        minPhoneDist = dp
                        isFirstPhone = (i == 0)
                    }
                }
            }
            if (minTextDist <= 1 && qNorm.length >= 4) {
                return (if (isFirstText) 750 else 650) to "fuzzy"
            }
            if (minPhoneDist <= 1 && qPhone.length >= 3) {
                return (if (isFirstPhone) 720 else 620) to "fuzzy"
            }
            if (minTextDist == 2 && qNorm.length >= 6) {
                return (if (isFirstText) 600 else 500) to "fuzzy"
            }
        }

        if (nameNorm.contains(qNorm) || nameCollapsed.contains(qCollapsed)) {
            return 400 to "partial"
        }
        return 0 to "none"
    }

    // Multi-token query matching (e.g. "Rahul Sharma" -> "Rahul Kumar Sharma" or "Sharma, Rahul")
    var matchedCount = 0
    var weightSum = 0
    var lastMatchedIdx = -1
    var inOrder = true

    for (qt in qTokens) {
        val qtPhone = phoneticContactKey(qt)
        var bestWeight = 0
        var bestIdx = -1
        for ((i, nt) in tokens.withIndex()) {
            val w = when {
                nt == qt -> 100
                qtPhone.isNotEmpty() && phoneticContactKey(nt) == qtPhone -> 90
                nt.startsWith(qt) -> 80
                qt.length >= 4 && levenshteinDistance(nt, qt) <= 1 -> 70
                qtPhone.length >= 3 && levenshteinDistance(phoneticContactKey(nt), qtPhone) <= 1 -> 65
                else -> 0
            }
            if (w > bestWeight) {
                bestWeight = w
                bestIdx = i
            }
        }
        if (bestWeight > 0) {
            matchedCount++
            weightSum += bestWeight
            if (bestIdx <= lastMatchedIdx) {
                inOrder = false
            }
            lastMatchedIdx = bestIdx
        }
    }

    if (matchedCount == qTokens.size) {
        val avgWeight = weightSum / qTokens.size
        val orderBonus = if (inOrder) 30 else 0
        return (840 + avgWeight / 2 + orderBonus) to "multi_token"
    }

    val avgWeight = weightSum / qTokens.size
    if (matchedCount >= 1 && avgWeight >= 40) {
        return (420 + avgWeight * 2) to "partial_token"
    }

    if (nameNorm.contains(qNorm) || nameCollapsed.contains(qCollapsed)) {
        return 400 to "partial"
    }

    return 0 to "none"
}

private fun phoneticContactKey(str: String): String {
    val norm = normalizeContactText(str)
    return norm
        .replace("ph", "f")
        .replace(Regex("c(?=[iey])"), "s")
        .replace("c", "k")
        .replace("q", "k")
        .replace("x", "ks")
        .replace("ee", "i")
        .replace("oo", "u")
        .replace("ou", "u")
        .replace("y", "i")
        .replace("w", "v")
        .replace(Regex("([a-z])\\1+"), "$1")
        .replace(Regex("\\s+"), "")
        .trim()
}

private fun levenshteinDistance(s1: String, s2: String): Int {
    if (s1 == s2) return 0
    if (s1.isEmpty()) return s2.length
    if (s2.isEmpty()) return s1.length
    val d = Array(s1.length + 1) { IntArray(s2.length + 1) }
    for (i in 0..s1.length) d[i][0] = i
    for (j in 0..s2.length) d[0][j] = j
    for (i in 1..s1.length) {
        for (j in 1..s2.length) {
            val cost = if (s1[i - 1] == s2[j - 1]) 0 else 1
            d[i][j] = minOf(
                d[i - 1][j] + 1,
                d[i][j - 1] + 1,
                d[i - 1][j - 1] + cost
            )
        }
    }
    return d[s1.length][s2.length]
}

private fun extractLastCalledAt(context: Context, phone: String): Long? {
    val hasCallLogPerm = ContextCompat.checkSelfPermission(
        context,
        android.Manifest.permission.READ_CALL_LOG
    ) == PackageManager.PERMISSION_GRANTED

    if (!hasCallLogPerm) return null

    val callProj = arrayOf(CallLog.Calls.NUMBER, CallLog.Calls.DATE)
    val callCursor = context.contentResolver.query(
        CallLog.Calls.CONTENT_URI,
        callProj,
        null,
        null,
        "${CallLog.Calls.DATE} DESC LIMIT 1"
    )

    callCursor?.use {
        val numberIdx = it.getColumnIndex(CallLog.Calls.NUMBER)
        while (it.moveToNext()) {
            val num = if (numberIdx >= 0) it.getString(numberIdx) ?: "" else ""
            val digits = num.replace(Regex("[^0-9]"), "")
            // Return the most recent call timestamp for matching numbers
            // Simple approach: just return the last called timestamp overall
            return it.getLong(it.getColumnIndexOrThrow(CallLog.Calls.DATE))
        }
    }

    return null
}
