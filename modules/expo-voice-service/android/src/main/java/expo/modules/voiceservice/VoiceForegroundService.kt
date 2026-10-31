package expo.modules.voiceservice

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AutomaticGainControl
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.Process as AndroidProcess
import androidx.core.app.NotificationCompat
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import java.util.concurrent.atomic.AtomicLong

/** On-device wake detector; each phrase hands off to voice interaction then returns to idle hotwording. */
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001
        const val DETECTED_NOTIFICATION_ID = 2002
        const val ACTION_WAKE_DETECTED = "com.localagent.action.WAKE_WORD_DETECTED"
        const val ACTION_WAKE_READY = "com.localagent.action.WAKE_WORD_READY"
        const val ACTION_WAKE_ERROR = "com.localagent.action.WAKE_WORD_ERROR"
        const val EXTRA_ERROR = "error"
        const val EXTRA_ACTION = "service_action"
        const val ACTION_START_WAKE = "start_wake_detection"
        const val ACTION_START_CAPTURE = "start_voice_capture"
        const val ACTION_PAUSE_WAKE = "pause_wake_detection"
        const val ACTION_STOP = "stop_wake_detection"
        const val PREFS_NAME = "local_agent_voice"
        const val PREF_WAKE_ENABLED = "wake_word_enabled"
        const val PREF_SPEECH_LANGUAGE = "speech_recognition_language"
        private const val MODEL_DIR = "sherpa-kws-mobile"
        private const val SAMPLE_RATE = 16_000
        private const val TAG = "LocalAgentWake"
        @Volatile private var activeAudioRecord: AudioRecord? = null
        @Volatile private var lastAudioReadUptimeMs = 0L

        fun isWakeDetectionRunning(): Boolean =
            activeAudioRecord?.recordingState == AudioRecord.RECORDSTATE_RECORDING &&
                android.os.SystemClock.elapsedRealtime() - lastAudioReadUptimeMs < 15_000

        fun startWakeDetection(context: Context) {
            try {
                androidx.core.content.ContextCompat.startForegroundService(
                    context,
                    Intent(context, VoiceForegroundService::class.java).setAction(ACTION_START_WAKE)
                )
            } catch (_: Exception) {}
        }
    }

    private val detectorGeneration = AtomicLong(0)
    @Volatile private var activeGeneration = 0L
    @Volatile private var audioRecord: AudioRecord? = null
    @Volatile private var detectorThread: Thread? = null
    @Volatile private var acousticEchoCanceler: AcousticEchoCanceler? = null
    @Volatile private var automaticGainControl: AutomaticGainControl? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        android.util.Log.i(TAG, "Service command: ${intent?.action ?: "restart"}")
        if (intent?.action == ACTION_PAUSE_WAKE) {
            stopDetector()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }
        if (intent?.getStringExtra(EXTRA_ACTION) == ACTION_STOP) {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit().putBoolean(PREF_WAKE_ENABLED, false).apply()
            stopDetector()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (intent?.action == ACTION_START_WAKE) prefs.edit().putBoolean(PREF_WAKE_ENABLED, true).apply()
        val wakeMode = intent?.action == ACTION_START_WAKE ||
            (intent == null && prefs.getBoolean(PREF_WAKE_ENABLED, false))
        startForegroundCompat(buildNotification(wakeMode))
        if (wakeMode) startDetector(startId)
        return if (wakeMode) START_STICKY else START_NOT_STICKY
    }

    private fun startDetector(startId: Int) {
        val existingThread = detectorThread
        if (existingThread?.isAlive == true) {
            if (activeAudioRecord?.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                sendBroadcast(Intent(ACTION_WAKE_READY).setPackage(packageName))
            } else if (activeGeneration == 0L) {
                Handler(mainLooper).postDelayed({
                    if (getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getBoolean(PREF_WAKE_ENABLED, false) &&
                        activeGeneration == 0L) {
                        startDetector(startId)
                    }
                }, 250)
            }
            return
        }

        val generation = detectorGeneration.incrementAndGet()
        activeGeneration = generation
        try {
            wakeLock = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "LocalAgent:WakeWord"
            ).also { it.acquire() }
            detectorThread = Thread({ detectWakePhrase(startId, generation) }, "LocalAgent-KWS").also {
                it.priority = Thread.NORM_PRIORITY - 1
                it.start()
            }
        } catch (error: Exception) {
            activeGeneration = 0L
            reportError(error.message ?: "Could not start the on-device wake phrase detector")
            stopSelf(startId)
        }
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(wakeMode: Boolean): Notification {
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val contentIntent = launchIntent?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        val stopIntent = Intent(this, VoiceForegroundService::class.java).putExtra(EXTRA_ACTION, ACTION_STOP)
        val stopPendingIntent = PendingIntent.getService(
            this, 1, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(if (wakeMode) "Hey Agent is armed" else "Voice session active")
            .setContentText(if (wakeMode) "On-device wake phrase detection is active. Tap Stop to turn off the microphone." else "The microphone is in use for your voice request.")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .apply { if (wakeMode) addAction(android.R.drawable.ic_media_pause, "Stop", stopPendingIntent) }
            .build()
    }

    private fun detectWakePhrase(serviceStartId: Int, generation: Long) {
        AndroidProcess.setThreadPriority(AndroidProcess.THREAD_PRIORITY_AUDIO)
        var spotter: KeywordSpotter? = null
        var stream: com.k2fsa.sherpa.onnx.OnlineStream? = null
        var localAudioRecord: AudioRecord? = null
        var localAcousticEchoCanceler: AcousticEchoCanceler? = null
        var localAutomaticGainControl: AutomaticGainControl? = null
        var wakeDetected = false
        try {
            val modelDir = MODEL_DIR
            spotter = KeywordSpotter(
                assetManager = assets,
                config = KeywordSpotterConfig(
                    featConfig = FeatureConfig(sampleRate = SAMPLE_RATE, featureDim = 80),
                    modelConfig = OnlineModelConfig(
                        transducer = OnlineTransducerModelConfig(
                            encoder = "$modelDir/encoder-epoch-12-avg-2-chunk-16-left-64.onnx",
                            decoder = "$modelDir/decoder-epoch-12-avg-2-chunk-16-left-64.onnx",
                            joiner = "$modelDir/joiner-epoch-12-avg-2-chunk-16-left-64.onnx",
                        ),
                        tokens = "$modelDir/tokens.txt",
                        numThreads = 1,
                        provider = "cpu",
                        modelType = "zipformer2",
                    ),
                    keywordsFile = "$modelDir/keywords.txt",
                    // High sensitivity for whisper and soft speech
                    keywordsScore = 2.5f,
                    keywordsThreshold = 0.015f,
                ),
            )
            stream = spotter.createStream()

            val minBuffer = AudioRecord.getMinBufferSize(
                SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
            )
            check(minBuffer > 0) { "This device could not initialize microphone audio" }
            val recorder = AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                maxOf(minBuffer, SAMPLE_RATE / 2),
            )
            check(recorder.state == AudioRecord.STATE_INITIALIZED) { "Microphone could not be opened" }
            localAudioRecord = recorder
            audioRecord = recorder

            try {
                if (AutomaticGainControl.isAvailable()) {
                    localAutomaticGainControl = AutomaticGainControl.create(recorder.audioSessionId)?.apply { enabled = true }
                    automaticGainControl = localAutomaticGainControl
                }
            } catch (_: Exception) {
                localAutomaticGainControl = null
                automaticGainControl = null
            }
            try {
                if (AcousticEchoCanceler.isAvailable()) {
                    localAcousticEchoCanceler = AcousticEchoCanceler.create(recorder.audioSessionId)?.apply { enabled = true }
                    acousticEchoCanceler = localAcousticEchoCanceler
                    android.util.Log.i(TAG, "Acoustic Echo Canceler enabled (rejecting device audio)")
                }
            } catch (_: Exception) {
                localAcousticEchoCanceler = null
                acousticEchoCanceler = null
            }
            recorder.startRecording()
            activeAudioRecord = recorder
            android.util.Log.i(TAG, "Wake detector ready; audio source=VOICE_RECOGNITION, sampleRate=$SAMPLE_RATE")
            sendBroadcast(Intent(ACTION_WAKE_READY).setPackage(packageName))

            val shortBuffer = ShortArray(SAMPLE_RATE / 10)
            while (activeGeneration == generation && !Thread.currentThread().isInterrupted) {
                val count = recorder.read(shortBuffer, 0, shortBuffer.size)
                if (count < 0) {
                    error("Microphone audio read failed with code $count")
                }
                if (count == 0) {
                    continue
                }
                lastAudioReadUptimeMs = android.os.SystemClock.elapsedRealtime()

                // Dynamic whisper gain: boost quiet speech while preventing clipping on loud volume
                var maxPeak = 0f
                for (i in 0 until count) {
                    val absVal = kotlin.math.abs(shortBuffer[i].toFloat())
                    if (absVal > maxPeak) maxPeak = absVal
                }
                val gain = if (maxPeak < 4000f) 3.5f else if (maxPeak < 12000f) 2.2f else 1.4f
                val samples = FloatArray(count) { (shortBuffer[it] / 32768.0f * gain).coerceIn(-1.0f, 1.0f) }

                stream.acceptWaveform(samples, sampleRate = SAMPLE_RATE)
                while (spotter.isReady(stream)) {
                    spotter.decode(stream)
                    if (spotter.getResult(stream).keyword.isNotBlank()) {
                        android.util.Log.i(TAG, "Wake phrase matched")
                        spotter.reset(stream)
                        wakeDetected = activeGeneration == generation
                        if (wakeDetected) activeGeneration = 0L
                        break
                    }
                }
            }
        } catch (error: Exception) {
            android.util.Log.e(TAG, "Wake detector failed", error)
            if (activeGeneration == generation) reportError(error.message ?: "Wake phrase detector failed")
            stopSelf(serviceStartId)
        } finally {
            try { localAudioRecord?.stop() } catch (_: Exception) {}
            try { localAudioRecord?.release() } catch (_: Exception) {}
            if (activeAudioRecord === localAudioRecord) {
                activeAudioRecord = null
                lastAudioReadUptimeMs = 0L
            }
            if (audioRecord === localAudioRecord) audioRecord = null
            try { localAutomaticGainControl?.release() } catch (_: Exception) {}
            if (automaticGainControl === localAutomaticGainControl) automaticGainControl = null
            try { localAcousticEchoCanceler?.release() } catch (_: Exception) {}
            if (acousticEchoCanceler === localAcousticEchoCanceler) acousticEchoCanceler = null
            try { stream?.release() } catch (_: Exception) {}
            try { spotter?.release() } catch (_: Exception) {}
            if (detectorThread === Thread.currentThread()) {
                detectorThread = null
                if (activeGeneration == generation) activeGeneration = 0L
                releaseWakeLock()
            }
        }
        if (wakeDetected) {
            val appVisible = isAppVisible()
            android.util.Log.i(TAG, "Wake handoff; appVisible=$appVisible")
            sendBroadcast(Intent(ACTION_WAKE_DETECTED).setPackage(packageName))
            if (!appVisible) {
                // Background wake: Show the Siri-style floating overlay in-place at that place!
                Handler(Looper.getMainLooper()).post {
                    AssistantOverlayManager.show(applicationContext)
                }
            }
            stopSelf(serviceStartId)
        }
    }

    private fun reportError(message: String) {
        sendBroadcast(Intent(ACTION_WAKE_ERROR).setPackage(packageName).putExtra(EXTRA_ERROR, message))
    }

    private fun isAppVisible(): Boolean {
        val activityManager = getSystemService(ACTIVITY_SERVICE) as? ActivityManager ?: return false
        return activityManager.runningAppProcesses
            ?.firstOrNull { it.pid == AndroidProcess.myPid() }
            ?.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    private fun isSystemAssistantSelected(): Boolean = try {
        android.service.voice.VoiceInteractionService.isActiveService(
            this,
            ComponentName(this, LocalAssistantVoiceInteractionService::class.java),
        )
    } catch (_: Exception) { false }

    private fun stopDetector() {
        activeGeneration = 0L
        try { audioRecord?.stop() } catch (_: Exception) {}
        val thread = detectorThread
        thread?.interrupt()
        if (thread !== Thread.currentThread()) {
            try { thread?.join(1_500) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
        }
        if (thread?.isAlive != true) detectorThread = null
        releaseWakeLock()
    }

    private fun releaseWakeLock() {
        try { if (wakeLock?.isHeld == true) wakeLock?.release() } catch (_: Exception) {}
        wakeLock = null
    }

    override fun onDestroy() {
        stopDetector()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Hey Agent wake phrase", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Visible while on-device wake phrase detection is armed"
            }
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }
}
