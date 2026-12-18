package com.localagent.dictation

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.ReactApplication
import com.localagent.voice.stt.SpeechRecognitionEngine
import com.localagent.voice.stt.SpeechRecognizerEngine
import kotlinx.coroutines.*
import java.util.Locale
import java.util.UUID

/**
 * GlobalAssistantController — runs Kyvanta's Global Voice Assistant directly from the
 * floating orb WITHOUT redirecting to MainActivity and WITHOUT inserting or displaying
 * any transcription text.
 *
 * Supports:
 *   - Multi-step UI automation: "open whatsapp, select search, type srimanth, click search"
 *   - System navigation & controls: "go home", "go back", "recents", "notifications", "volume up/down"
 *   - Spoken Q&A feedback via Android TextToSpeech
 */
class GlobalAssistantController private constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "GlobalAssistant"

        @Volatile
        private var instance: GlobalAssistantController? = null

        fun getInstance(context: Context): GlobalAssistantController {
            return instance ?: synchronized(this) {
                instance ?: GlobalAssistantController(context.applicationContext).also {
                    instance = it
                }
            }
        }
    }

    private var srEngine: SpeechRecognizerEngine? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())

    @Volatile
    private var isActive = false
    @Volatile
    private var commandDispatcher: ((requestId: String, text: String) -> Unit)? = null
    private var pendingRequestId: String? = null
    private var pendingTimeoutJob: Job? = null
    private var listenRestartJob: Job? = null

    fun setCommandDispatcher(dispatcher: ((requestId: String, text: String) -> Unit)?) {
        commandDispatcher = dispatcher
    }

    fun onBridgeResponse(requestId: String, responseText: String) {
        if (!isActive || pendingRequestId != requestId) return
        pendingRequestId = null
        pendingTimeoutJob?.cancel()
        pendingTimeoutJob = null
        speakAndContinue(responseText)
    }

    init {
        tts = TextToSpeech(context) { status ->
            ttsReady = (status == TextToSpeech.SUCCESS)
            if (ttsReady) tts?.language = Locale.getDefault()
        }
    }

    fun isRunning(): Boolean = isActive

    fun startAssistantSession() {
        if (isActive) {
            stopAssistantSession()
            return
        }
        isActive = true
        listenRestartJob?.cancel()
        listenRestartJob = null
        startListeningCycle()
    }

    private fun startListeningCycle() {
        if (!isActive) return
        val overlay = GlobalAssistantOverlayService.getInstance(context)
        overlay.updateState(DictationState.RECORDING)

        val lang = context.getSharedPreferences("kyvanta_dictation", 0)
            .getString("language", Locale.getDefault().toLanguageTag())
            ?: Locale.getDefault().toLanguageTag()

        cleanupSr()
        val engine = SpeechRecognizerEngine(context).also {
            it.continuousDictationMode = true
            srEngine = it
        }
        engine.initialize(null, lang)
        engine.setListener(object : SpeechRecognitionEngine.RecognitionListener {
            override fun onPartialResult(text: String, confidence: Float) {
                // Intentionally no transcription output
            }

            override fun onFinalResult(text: String, confidence: Float) {
                if (!isActive) return
                val trimmed = text.trim()
                if (trimmed.isEmpty()) {
                    scheduleRestartListening(150L)
                    return
                }

                Log.i(TAG, "Assistant command received (len=${trimmed.length})")
                overlay.updateState(DictationState.PROCESSING)
                cleanupSr()

                val dispatcher = commandDispatcher
                if (!isInstantSystemNavCommand(trimmed)) {
                    scope.launch {
                        val resolvedDispatcher = dispatcher ?: warmAndAwaitBridgeDispatcher()
                        if (!isActive) return@launch
                        if (resolvedDispatcher != null) {
                            val reqId = UUID.randomUUID().toString()
                            pendingRequestId = reqId
                            pendingTimeoutJob?.cancel()
                            pendingTimeoutJob = scope.launch {
                                delay(45_000L)
                                if (isActive && pendingRequestId == reqId) {
                                    pendingRequestId = null
                                    val fallback = executeCommandChain(trimmed)
                                    speakAndContinue(fallback)
                                }
                            }
                            resolvedDispatcher(reqId, trimmed)
                        } else {
                            val reply = executeCommandChain(trimmed)
                            speakAndContinue(reply)
                        }
                    }
                } else {
                    scope.launch {
                        val reply = executeCommandChain(trimmed)
                        speakAndContinue(reply)
                    }
                }
            }

            override fun onError(errorCode: String, message: String) {
                if (!isActive) return
                // ERROR_INSUFFICIENT_PERMISSIONS (9) or unavailable recognizer are fatal;
                // silence/no-match/client/busy errors must keep the 1-tap session alive.
                val isFatal = errorCode == "SR_ERROR_9" ||
                    (errorCode == "START_ERROR" && !android.speech.SpeechRecognizer.isRecognitionAvailable(context))
                if (isFatal) {
                    Log.w(TAG, "Fatal Assistant SR error: $errorCode")
                    stopAssistantSessionWithError()
                    return
                }
                Log.d(TAG, "Transient Assistant SR event ($errorCode) — staying alive")
                scheduleRestartListening(300L)
            }
        })
        engine.startRecognition()
    }

    private fun scheduleRestartListening(delayMs: Long) {
        if (!isActive) return
        listenRestartJob?.cancel()
        listenRestartJob = scope.launch {
            delay(delayMs)
            if (isActive) {
                startListeningCycle()
            }
        }
    }

    private fun stopAssistantSessionWithError() {
        isActive = false
        listenRestartJob?.cancel()
        pendingTimeoutJob?.cancel()
        pendingRequestId = null
        cleanupSr()
        val overlay = GlobalAssistantOverlayService.getInstance(context)
        overlay.updateState(DictationState.ERROR)
        scope.launch {
            delay(1200)
            if (!isActive) {
                overlay.updateState(DictationState.IDLE)
            }
        }
    }

    fun stopAssistantSession() {
        isActive = false
        listenRestartJob?.cancel()
        listenRestartJob = null
        pendingTimeoutJob?.cancel()
        pendingTimeoutJob = null
        pendingRequestId = null
        cleanupSr()
        runCatching { tts?.stop() }
        GlobalAssistantOverlayService.getInstance(context).updateState(DictationState.IDLE)
        runCatching {
            context.stopService(Intent(context, DictationForegroundService::class.java))
        }
    }

    private suspend fun warmAndAwaitBridgeDispatcher(): ((String, String) -> Unit)? {
        commandDispatcher?.let { return it }
        runCatching {
            val reactApp = context.applicationContext as? ReactApplication ?: return null
            reactApp.reactHost?.start()
        }.onFailure { e ->
            Log.w(TAG, "Failed to warm ReactHost headlessly: ${e.message}")
            return null
        }
        repeat(45) {
            commandDispatcher?.let { return it }
            delay(100L)
        }
        return commandDispatcher
    }

    private fun isInstantSystemNavCommand(raw: String): Boolean {
        val cmd = raw.lowercase(Locale.ROOT).trim()
        // Only fast-path single standalone hardware/nav commands; route all app & UI automation
        // commands through AIOrchestrator + ScreenAgentLoop.
        if (cmd.contains(",") || cmd.contains(" and ") || cmd.contains(" then ")) {
            return false
        }
        return cmd == "go home" ||
            cmd == "home" ||
            cmd == "go back" ||
            cmd == "back" ||
            cmd == "recents" ||
            cmd == "recent apps" ||
            cmd == "notifications" ||
            cmd == "open notifications" ||
            cmd == "volume up" ||
            cmd == "volume down"
    }

    // ─── Multi-step UI automation ─────────────────────────────────────────────

    private suspend fun executeCommandChain(raw: String): String {
        val steps = raw.split(Regex("\\s*(?:,|\\band then\\b|\\bthen\\b)\\s*", RegexOption.IGNORE_CASE))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        if (steps.isEmpty()) return "I didn't catch that."

        var lastReply = "Done."
        for ((index, step) in steps.withIndex()) {
            if (!isActive) break
            lastReply = executeSingleStep(step.lowercase(Locale.ROOT), step)
            if (index < steps.lastIndex) {
                // Allow target app / UI transition to settle before next step
                delay(if (step.lowercase(Locale.ROOT).startsWith("open ")) 1400L else 750L)
            }
        }
        return lastReply
    }

    private suspend fun executeSingleStep(cmd: String, original: String): String {
        val a11y = DictationAccessibilityService.activeInstance

        return when {
            cmd.startsWith("open ") -> {
                val app = cmd.removePrefix("open ").trim()
                if (tryLaunchAppByName(app)) "Opening $app." else "Could not find $app."
            }
            cmd.startsWith("search ") || cmd.startsWith("find ") || cmd.startsWith("look up ") -> {
                val query = original
                    .replaceFirst(Regex("^(search(\\s+for)?|find|look\\s+up)\\s+", RegexOption.IGNORE_CASE), "")
                    .trim()
                if (query.isEmpty()) {
                    "What would you like to search for?"
                } else if (searchInActiveApp(a11y, query)) {
                    "Searching for $query."
                } else {
                    "Could not find a search box in the current app."
                }
            }
            cmd.startsWith("type ") || cmd.startsWith("enter ") || cmd.startsWith("write ") -> {
                val textToType = original.replaceFirst(Regex("^(type|enter|write)\\s+", RegexOption.IGNORE_CASE), "").trim()
                if (typeIntoFocusedOrFirstEditable(a11y, textToType)) "Typed $textToType." else "No editable field found."
            }
            cmd.startsWith("select ") || cmd.startsWith("click ") || cmd.startsWith("tap ") || cmd.startsWith("press ") -> {
                val target = cmd.replaceFirst(Regex("^(select|click|tap|press)\\s+"), "")
                    .removeSuffix(" button")
                    .removeSuffix(" icon")
                    .trim()
                if (clickNodeByQuery(a11y, target)) "Selected $target." else "Could not find $target."
            }
            cmd.contains("go home") || cmd == "home" -> {
                a11y?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
                "Going home."
            }
            cmd.contains("go back") || cmd == "back" -> {
                a11y?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
                "Going back."
            }
            cmd.contains("recent") || cmd.contains("switch app") -> {
                a11y?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS)
                "Opening recent apps."
            }
            cmd.contains("notification") -> {
                a11y?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS)
                "Opening notifications."
            }
            cmd.contains("scroll down") -> {
                scrollActiveWindow(a11y, forward = true)
                "Scrolling down."
            }
            cmd.contains("scroll up") -> {
                scrollActiveWindow(a11y, forward = false)
                "Scrolling up."
            }
            cmd.contains("volume up") || cmd.contains("louder") -> {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                am?.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
                "Volume increased."
            }
            cmd.contains("volume down") || cmd.contains("quieter") -> {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                am?.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
                "Volume decreased."
            }
            else -> answerBasicQuestion(cmd)
        }
    }

    private fun clickNodeByQuery(a11y: AccessibilityService?, query: String): Boolean {
        val root = a11y?.rootInActiveWindow ?: return false
        val target = findNodeMatching(root, query) ?: return false
        var current: AccessibilityNodeInfo? = target
        while (current != null) {
            if (current.isClickable) {
                return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            current = current.parent
        }
        return target.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    private fun findNodeMatching(node: AccessibilityNodeInfo, query: String): AccessibilityNodeInfo? {
        val text = node.text?.toString()?.lowercase(Locale.ROOT).orEmpty()
        val desc = node.contentDescription?.toString()?.lowercase(Locale.ROOT).orEmpty()
        val viewId = node.viewIdResourceName?.lowercase(Locale.ROOT).orEmpty()

        if (text.contains(query) || desc.contains(query) || viewId.contains(query)) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findNodeMatching(child, query)
            if (match != null) return match
        }
        return null
    }

    private suspend fun searchInActiveApp(a11y: AccessibilityService?, query: String): Boolean {
        val svc = a11y ?: return false
        var editable = svc.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }
            ?: svc.rootInActiveWindow?.let { findFirstEditable(it) }

        if (editable == null) {
            if (clickNodeByQuery(svc, "search")) {
                delay(450L)
                editable = svc.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }
                    ?: svc.rootInActiveWindow?.let { findFirstEditable(it) }
            }
        }

        val target = editable ?: return false
        target.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        val args = Bundle().apply {
            putString(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, query)
        }
        if (!target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) {
            return false
        }

        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            val submitted = target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
            if (submitted) return true
        }
        clickNodeByQuery(svc, "search")
        return true
    }

    private fun typeIntoFocusedOrFirstEditable(a11y: AccessibilityService?, text: String): Boolean {
        val svc = a11y ?: return false
        val target = svc.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }
            ?: svc.rootInActiveWindow?.let { findFirstEditable(it) }
            ?: return false

        target.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        val args = Bundle().apply {
            putString(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    private fun findFirstEditable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isEditable && node.isVisibleToUser) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findFirstEditable(child)
            if (found != null) return found
        }
        return null
    }

    private fun scrollActiveWindow(a11y: AccessibilityService?, forward: Boolean) {
        val root = a11y?.rootInActiveWindow ?: return
        val scrollable = findFirstScrollable(root) ?: return
        scrollable.performAction(
            if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
            else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
        )
    }

    private fun findFirstScrollable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isScrollable) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findFirstScrollable(child)
            if (found != null) return found
        }
        return null
    }

    private fun answerBasicQuestion(cmd: String): String {
        return when {
            cmd.contains("time") -> {
                val cal = java.util.Calendar.getInstance()
                val hour = cal.get(java.util.Calendar.HOUR).let { if (it == 0) 12 else it }
                val min = cal.get(java.util.Calendar.MINUTE)
                val amPm = if (cal.get(java.util.Calendar.AM_PM) == java.util.Calendar.AM) "AM" else "PM"
                "It is $hour ${if (min < 10) "oh $min" else "$min"} $amPm."
            }
            cmd.contains("date") || cmd.contains("day") -> {
                val fmt = java.text.SimpleDateFormat("EEEE, MMMM d", Locale.getDefault())
                "Today is ${fmt.format(java.util.Date())}."
            }
            else -> "Got it."
        }
    }

    private fun tryLaunchAppByName(appName: String): Boolean {
        val pm = context.packageManager
        val knownPackages = mapOf(
            "whatsapp" to "com.whatsapp",
            "youtube" to "com.google.android.youtube",
            "chrome" to "com.android.chrome",
            "brave" to "com.brave.browser",
            "gmail" to "com.google.android.gm",
            "maps" to "com.google.android.apps.maps",
            "messages" to "com.google.android.apps.messaging",
            "telegram" to "org.telegram.messenger",
            "settings" to "com.android.settings",
            "camera" to "com.android.camera"
        )
        knownPackages.entries.firstOrNull { appName.contains(it.key) }?.let { (_, pkg) ->
            pm.getLaunchIntentForPackage(pkg)?.let { intent ->
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                return true
            }
        }
        // Fallback: search installed launcher apps by label
        val mainIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val apps = pm.queryIntentActivities(mainIntent, 0)
        val match = apps.firstOrNull {
            it.loadLabel(pm).toString().lowercase(Locale.ROOT).contains(appName)
        }
        if (match != null) {
            pm.getLaunchIntentForPackage(match.activityInfo.packageName)?.let { intent ->
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                return true
            }
        }
        return false
    }

    private fun speakAndContinue(text: String) {
        if (!isActive) return
        val overlay = GlobalAssistantOverlayService.getInstance(context)
        overlay.updateState(DictationState.COMPLETED)

        if (!ttsReady || text.isEmpty()) {
            resumeListeningSoon()
            return
        }

        val utteranceId = UUID.randomUUID().toString()
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) { resumeListeningSoon() }
            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) { resumeListeningSoon() }
        })
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), utteranceId)
    }

    private fun resumeListeningSoon() {
        scope.launch {
            delay(500L)
            if (isActive) {
                startListeningCycle()
            } else {
                GlobalAssistantOverlayService.getInstance(context).updateState(DictationState.IDLE)
                runCatching {
                    context.stopService(Intent(context, DictationForegroundService::class.java))
                }
            }
        }
    }

    private fun cleanupSr() {
        srEngine?.release()
        srEngine = null
    }
}
