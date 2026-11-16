# Android and Native Platform Engineering Standards

## 1. Native Architecture & Expo Modules System

This project combines React Native (Expo SDK 58 / RN 0.88+) with custom native Android modules written in **Kotlin** and **C++20 (NDK)**. All native platform integrations are packaged as local Expo Modules in the `modules/` directory:

```text
modules/
├── expo-voice-service/          # VoiceInteractionService, Assistant Role, AudioRecord, KWS
├── expo-local-ai/               # llama.rn NDK C++20 bridge, hardware feature detection
├── expo-agent-tools/            # Device status, torch, alarms, calendar, contacts
├── expo-background-downloader/  # WorkManager & Foreground download service
└── expo-apk-updater/            # Self-contained in-app updater
```

---

## 2. Android VoiceInteractionService & Assistant Role

### Voice Assistant Architecture
To function as the default Android digital assistant (invoked via home button long-press or hotword):
1. **Manifest Service Declaration**:
   - `VoiceInteractionService` must be declared in `AndroidManifest.xml` with:
     - `android:permission="android.permission.BIND_VOICE_INTERACTION"`
     - `<meta-data android:name="android.voice_interaction" android:resource="@xml/voice_interaction_service" />`
2. **Session Lifecycle**:
   - `VoiceInteractionSession` manages the floating assistant window overlay.
   - When opened, it binds to the continuous microphone stream, initializes VAD, and presents the `KVoiceOrb` or `SiriAudioWaveRibbon` UI.
   - On release or task completion, the session must promptly hide and stop microphone capture.

---

## 3. Background Services & OS Restrictions

Android enforces strict background execution limits (Doze Mode, App Standby, Battery Optimization):

### A. Foreground Services with Notification
- When continuously listening for wake words or processing speech in the background, run as an **Android Foreground Service**.
- Mandatory requirements:
  - Display an ongoing, low-priority notification with accurate status: *"AI Assistant is listening for wake word"*.
  - Declare appropriate `foregroundServiceType` in manifest (e.g., `microphone`, `shortService`).
  - Stop the foreground service immediately when voice listening is toggled off by the user.

### B. WorkManager for Model Downloads (`modules/expo-background-downloader`)
- Never perform multi-gigabyte GGUF model downloads in a short-lived React Native background task.
- Use Android `WorkManager` with a `ForegroundInfo` notification:
  - Supports automatic resume across network drops and device reboots.
  - Applies constraints: `NetworkType.UNMETERED` (prefer Wi-Fi) and `RequiresStorageNotLow`.

---

## 4. NDK C++20 & JNI Memory Safety

The local AI engine executes via native C++ shared libraries (`llama.rn`, `sherpa-onnx`):

### JNI & Native Safety Rules
1. **Zero Raw Pointer Leaks**:
   - Every native model context allocated via `llama_new_context_with_model` must be paired with an explicit `llama_free`.
   - Never rely on the Java/Hermes garbage collector to finalize native C++ memory blocks.
2. **Exception Handling Across JNI**:
   - C++ exceptions (`std::exception`) must never cross the JNI boundary into the JVM. Catch all C++ exceptions in the JNI wrapper and rethrow them as `java.lang.RuntimeException`.
3. **Thread Safety**:
   - Do not call JNI methods from non-attached POSIX background threads. Always call `AttachCurrentThread` and `DetachCurrentThread` properly in C++ workers.

---

## 5. Hardware Capability Detection & Acceleration Realities

### GPU & NPU Backend Verification
1. **Adreno 600 Series Reality Check**:
   - Devices with Adreno 600 GPUs (e.g., Realme GT with Adreno 660 / Snapdragon 888) frequently fail or experience driver memory crashes with mobile OpenCL/Vulkan LLM backends.
   - `HardwareAccelerationDetector.ts` must identify the GPU chipset. If the GPU is below Adreno 700 series, default to CPU inference with multi-core NEON acceleration.
2. **Hexagon NPU / HTP Backends**:
   - Hexagon tensor acceleration requires specific vendor OEM blobs packaged in the build.
   - If the Hexagon SDK or device drivers are not confirmed present at runtime, fall back cleanly to CPU without crashing.

---

## 6. Android App Lifecycle & Memory Trimming

Mobile apps are frequently killed or backgrounded by the Android OS:
1. **Handling `onTrimMemory(level)`**:
   - `TRIM_MEMORY_RUNNING_MODERATE`: Prune audio cache buffers and non-essential conversation history.
   - `TRIM_MEMORY_RUNNING_CRITICAL`: Unload idle model weights, flush state to SQLite, and release unneeded native allocations.
2. **Activity Recreation**:
   - Handle configuration changes (screen rotation, dark/light theme switch) gracefully. Never re-trigger model downloads or reset active voice sessions on configuration changes.

---

## 7. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Android Platform Consequence | Proper Approach |
| :--- | :--- | :--- |
| **Silent background mic capture** | Android OS terminates app; flagged as spyware by Play Protect. | Use Foreground Service with prominent persistent notification. |
| **Downloading 2GB GGUF in JS fetch** | Network timeout / process killed when app is backgrounded. | Use Android `WorkManager` via `expo-background-downloader`. |
| **Assuming all GPUs support OpenCL** | SIGSEGV crash during `initLlama()`. | Probe backend safely; fallback to CPU if untested or older chipset. |
| **Ignoring JNI pointer deallocation** | Progressive native RAM leak until kernel OOM kills app. | Explicitly invoke native destructor on session end. |
| **Leaving AudioRecord unclosed** | Locks microphone hardware; other apps cannot record audio. | Always call `stop()` and `release()` in `finally` blocks. |

---

## 8. Verification Checklist

- [ ] Does `VoiceInteractionService` declare `BIND_VOICE_INTERACTION` permission?
- [ ] Are all background downloads managed via WorkManager with progress notifications?
- [ ] Are native C++ allocations explicitly freed when models are unloaded?
- [ ] Is GPU acceleration safely guarded with automatic fallback to CPU?
- [ ] Does the app handle Android `onTrimMemory` without crashing?
