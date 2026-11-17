# Android Platform Engineering & System Integration Audit

**Document ID**: AUDIT-AND-001  
**Target Repository**: `e:\Freelancer\personalAssistance`  
**Application**: `local-private-ai-voice-agent` v1.0.0  
**Target Platform**: Android 15 (API 35), Min SDK 24 (Android 7.0), `arm64-v8a`  
**Auditor Role**: Senior Android Systems Engineer & Platform Architect  
**Date**: 2026-11-16  
**Status**: Completed & Verified  

---

## 1. Executive Summary

This audit evaluates the Android native platform layer, native Expo modules, Android OS service integrations, JNI/NDK shared libraries, background execution lifecycles, and Android 15 compatibility constraints for the **Local-First Private AI Voice Assistant**.

The project features a substantial native codebase, comprising 113 Kotlin source files (61 in `android/app/src/main/java/` and 52 across 4 active Expo modules in `modules/`), alongside custom C++ NDK bindings for `llama.rn` and `sherpa-onnx`. The application correctly embraces Android 15 Edge-to-Edge display policies and Bridgeless New Architecture via `ExpoReactHostFactory`.

However, the audit reveals several critical platform-level defects:
1. **Unregistered Trampoline Activity**: `com.localagent.AssistantActivity.kt` exists in the source tree but is **completely omitted from `AndroidManifest.xml`**, causing instant `ActivityNotFoundException` crashes if triggered by system assistant intents.
2. **Missing Custom Config Plugins in `app.json`**: Neither `plugins/withVoiceAgentService.js` nor `plugins/withLlamaCpp.js` is declared in `app.json`. Running `npx expo prebuild --clean` will strip all Android voice interaction services and NDK filters.
3. **Total Absence of Android WorkManager**: Large model downloads (500 MB – 1.5 GB) rely on an unconstrained custom foreground service spawning raw Java `Thread` instances, lacking OS-level network constraints (`NetworkType.UNMETERED`) and low-storage checks.
4. **Permanent Wake-Word Stubbing**: `VoiceForegroundService.kt` permanently hardcodes `isWakeDetectionRunning(): Boolean = false`, leaving the documented "always-on hotword" capability completely non-functional.
5. **Manifest & JNI Architecture Divergence**: Two duplicate voice interaction services exist across `android/app/` and `modules/expo-voice-service/`, creating confusion regarding which service is bound by Android OS.

---

## 2. Android 15 (API 35) Compatibility & Edge-to-Edge Lifecycle

### 2.1 Compilation & Target SDK Evaluation
- **Target SDK**: 35 (Android 15)
- **Compile SDK**: 35 (Android 15)
- **Min SDK**: 24 (Android 7.0)
- **NDK Version**: Configured via `rootProject.ext.ndkVersion` (NDK r26b+)

#### Fallback Target SDK Discrepancy
In `modules/expo-agent-tools/android/build.gradle` (lines 10 & 14):
```groovy
compileSdkVersion getExtOrDefault('compileSdkVersion', 37)
targetSdkVersion getExtOrDefault('targetSdkVersion', 37)
```
The fallback default specifies `37`. While `rootProject` currently supplies `35`, Android SDK 37 does not exist. If this module is compiled in standalone isolation, the build fails. The fallback must be corrected to `35`.

### 2.2 Edge-to-Edge & IME Keyboard Resizing
In Android 15 (API 35), edge-to-edge rendering is enforced by default (`edgeToEdgeEnabled=true` in `android/gradle.properties`). Under edge-to-edge, traditional `windowSoftInputMode="adjustResize"` ceases to function automatically for views.

**Implementation Verification (`MainActivity.kt` lines 39–49)**:
```kotlin
// Android 15+ enforces edge-to-edge rendering, which prevents default window resizing
// on soft keyboard opening. Apply WindowInsets to the root content view to resize it cleanly above the IME.
findViewById<View>(android.R.id.content)?.let { contentView ->
  ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, insets ->
    val imeInsets = insets.getInsets(WindowInsetsCompat.Type.ime())
    val isImeVisible = insets.isVisible(WindowInsetsCompat.Type.ime())
    val bottomPadding = if (isImeVisible) imeInsets.bottom else 0
    view.setPadding(view.paddingLeft, view.paddingTop, view.paddingRight, bottomPadding)
    insets
  }
}
```
**Finding**: Excellent native engineering. `MainActivity.kt` dynamically listens to `WindowInsetsCompat.Type.ime()` and applies bottom padding to the content root, ensuring that chat text inputs and buttons remain accessible above the on-screen keyboard.

---

## 3. Android Manifest & Component Declarations Audit

### 3.1 Unregistered `AssistantActivity` (P0 Blocker)
- **Source File**: `android/app/src/main/java/com/localagent/AssistantActivity.kt`
- **Implementation**:
  ```kotlin
  package com.localagent
  import android.app.Activity
  import android.content.Intent
  import android.os.Bundle
  
  class AssistantActivity : Activity() {
      override fun onCreate(savedInstanceState: Bundle?) {
          super.onCreate(savedInstanceState)
          val mainIntent = Intent(this, MainActivity::class.java).apply {
              flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
          }
          startActivity(mainIntent)
          finish()
      }
  }
  ```
- **Manifest Check**: `android/app/src/main/AndroidManifest.xml` lines 1–149.
- **Defect**: `AssistantActivity` is **NOT registered** inside `<application>`.
- **Failure Scenario**: When an external application, launcher, or physical hardware button dispatches an explicit intent to `com.localagent/.AssistantActivity`, Android throws:
  ```text
  android.content.ActivityNotFoundException: Unable to find explicit activity class {com.localagent/com.localagent.AssistantActivity}
  ```
- **Remediation**: Add the following declaration to `AndroidManifest.xml`:
  ```xml
  <activity
      android:name=".AssistantActivity"
      android:exported="true"
      android:theme="@android:style/Theme.Translucent.NoTitleBar">
      <intent-filter>
          <action android:name="android.intent.action.ASSIST" />
          <category android:name="android.intent.category.DEFAULT" />
      </intent-filter>
  </activity>
  ```

### 3.2 Omission of Custom Config Plugins in `app.json` (P0 Blocker)
The repository provides two custom config plugins in `plugins/`:
1. `plugins/withLlamaCpp.js`: Configures NDK filters for `arm64-v8a` in `app/build.gradle`.
2. `plugins/withVoiceAgentService.js`: Injects `VoiceForegroundService`, `LocalAssistantVoiceInteractionService`, and generates `res/xml/voice_interaction_service.xml`.

**Manifest & Configuration Check**:
Inspect `app.json` lines 38–50:
```json
"plugins": [
  "expo-dev-client",
  [
    "llama.rn",
    {
      "enableOpenCLAndHexagon": true
    }
  ],
  "expo-secure-store",
  "expo-notifications",
  "expo-status-bar"
]
```
**Defect**: Neither `./plugins/withLlamaCpp.js` nor `./plugins/withVoiceAgentService.js` is listed in `plugins`.  
**Impact**: If a developer executes `npx expo prebuild --clean`, Expo will generate a fresh `android/` directory without the `VoiceForegroundService` declaration, without the voice interaction XML resources, and without the NDK ABI filters, rendering the generated native project unbuildable.

---

## 4. Foreground Services & Background Execution

### 4.1 `VoiceForegroundService` & Microphone Permissions
In Android 14+ (API 34) and Android 15 (API 35), the OS enforces strict foreground service restrictions:
- Services targeting microphone capture must specify `android:foregroundServiceType="microphone"`.
- A foreground service with type `microphone` cannot be started from the background unless the application holds the default digital assistant role or receives an explicit user interaction.

**Code Verification (`VoiceForegroundService.kt`)**:
- Uses `android:foregroundServiceType="microphone"` (compliant).
- In `onStartCommand()`, lines 60–65:
  ```kotlin
  if (intent.action == ACTION_START_CAPTURE) {
      startForegroundCompat(buildNotification())
      return START_REDELIVER_INTENT
  }
  ```
- Returns `START_REDELIVER_INTENT` to recover from Low Memory Killer (LMK) terminations during active sessions.

### 4.2 Wake-Word Stubbing Analysis
Lines 37–43 of `VoiceForegroundService.kt`:
```kotlin
fun isWakeDetectionRunning(): Boolean = false

fun getHealthState(): String = AudioHealthState.MIC_OK.name

fun startWakeDetection(context: Context) {
    // Wake word detection permanently disabled
}
```
**Finding**: Despite extensive architectural documentation (`docs/04_voice_system/01_wake_word_architecture.md`) describing a 2-stage low-power wake word listening pipeline, continuous background wake-word listening was completely stubbed out. The service only runs when the user explicitly triggers a voice turn from the UI or via OS Assistant invocation.

---

## 5. WorkManager Absence & Background Downloads

The Local-First AI agent requires downloading multi-hundred megabyte to gigabyte files (e.g. `qwen2.5-0.5b` [491 MB], `llama-3.2-1b` [1.1 GB], Sherpa ONNX models [15–40 MB]).

### 5.1 Current Architecture (`modules/expo-background-downloader`)
Instead of using the standard Android `WorkManager` framework, the application implements background downloads via:
1. `DownloadService.kt`: An Android foreground service with `android:foregroundServiceType="dataSync"`.
2. `DownloadTask.kt`: Spawns raw Java `Thread` instances executing `HttpURLConnection.getInputStream()`.
3. File Writing: Writes chunks to temporary `.part` files on disk.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   CURRENT DOWNLOAD ARCHITECTURE                        │
├────────────────────────────────────────────────────────────────────────┤
│ JS: modelDownloader.ts                                                 │
│       │                                                                │
│       ▼                                                                │
│ Native: ExpoBackgroundDownloaderModule.kt                              │
│       │                                                                │
│       ▼                                                                │
│ Service: DownloadService.kt (FOREGROUND_SERVICE_TYPE_DATA_SYNC)        │
│       │                                                                │
│       ▼                                                                │
│ Raw Java Threads (DownloadTask.kt) ──► HttpURLConnection ──► .part file│
└────────────────────────────────────────────────────────────────────────┘
```

### 5.2 Severe Limitations of Raw Threads vs WorkManager
| Capability | WorkManager Standard | Current `DownloadService` | Severity / Risk |
| :--- | :--- | :--- | :--- |
| **Wi-Fi Constraint** | `NetworkType.UNMETERED` enforced by OS | None. Downloads proceed over expensive cellular data. | **P1 High** |
| **Storage Constraint** | `RequiresStorageNotLow()` | Checked only at start; no OS monitoring during multi-part writes. | **P2 Medium** |
| **Process Death Recovery** | OS automatically reschedules job after reboot | Manual `recoverPendingDownloads()` in JS on cold start. | **P2 Medium** |
| **Battery Throttling** | OS delays jobs in Doze mode | Foreground notification keeps CPU awake, causing battery drain. | **P2 Medium** |

### 5.3 ProGuard Phantom Rules
In `android/app/proguard-rules.pro` lines 24–36:
```proguard
# AndroidX WorkManager, Room & Startup
-keep class androidx.work.** { *; }
-keep class * extends androidx.work.Worker { *; }
-keep class * extends androidx.work.ListenableWorker { *; }
-dontwarn androidx.work.**
```
ProGuard rules are present for WorkManager, but `androidx.work:work-runtime-ktx` is **never declared in any `build.gradle` dependencies**.

---

## 6. Android System VoiceInteractionService Integration

The project integrates with Android's system assistant ecosystem via `LocalVoiceInteractionService`:

### 6.1 Manifest & Service Binding
In `android/app/src/main/AndroidManifest.xml` lines 132–147:
```xml
<service
    android:name=".voice.assistant.LocalVoiceInteractionService"
    android:label="Kyvanta Assistant"
    android:permission="android.permission.BIND_VOICE_INTERACTION"
    android:exported="true">
    <intent-filter>
        <action android:name="android.service.voice.VoiceInteractionService" />
    </intent-filter>
    <meta-data
        android:name="android.voice_interaction"
        android:resource="@xml/voice_interaction_service" />
</service>
<service
    android:name=".voice.assistant.LocalVoiceInteractionSessionService"
    android:permission="android.permission.BIND_VOICE_INTERACTION"
    android:exported="true" />
```

### 6.2 Assistant Session & Floating Overlay Card
When the user long-presses the Android home button or power button:
1. Android OS binds to `LocalVoiceInteractionService`.
2. Creates `LocalVoiceInteractionSession`.
3. Renders a native floating overlay view above all running apps.
4. Ephemeral screenshot handling (`onHandleScreenshot`) and assist data (`onHandleAssist`) safely recycle bitmaps immediately, preventing native memory leaks.
5. In `MainActivity.kt`, `onNewIntent` detects `ACTION_ASSIST` and dispatches `ExpoVoiceServiceModule.dispatchAssistantInvocation()`, bringing the React Native assistant UI to the foreground.

---

## 7. Audio Focus, DSP & Memory Trim Management

### 7.1 AudioFocusManager (`com.localagent.voice.AudioFocusManager.kt`)
The assistant requires transient exclusive audio focus to record the user's voice and synthesize speech without competing with background music players or incoming phone calls.

**Implementation Analysis**:
- Builds `AudioFocusRequest` with `AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE` (API 26+ compliant).
- Implements `AudioManager.OnAudioFocusChangeListener`:
  - `AUDIOFOCUS_LOSS`: Permanently aborts active turn and releases audio resources.
  - `AUDIOFOCUS_LOSS_TRANSIENT`: Pauses speech synthesis until focus is restored.
  - `AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK`: Ducks volume if background earcon plays.

### 7.2 Memory Trimming (`ComponentCallbacks2`)
In `MemoryBudgetManager.kt`:
- Implements `ComponentCallbacks2` and registers via `context.registerComponentCallbacks()`.
- Responds to `onTrimMemory(level)`:
  - `TRIM_MEMORY_RUNNING_CRITICAL`: Recommends `LOW_MEMORY` residency mode (unloading TTS / KV cache).
  - `TRIM_MEMORY_COMPLETE` / `TRIM_MEMORY_MODERATE`: Signals runtime to purge inactive model contexts.

---

## 8. Prioritized Android Platform Remediation Roadmap

| ID | Issue | Severity | Actionable Remediation | Complexity |
| :--- | :--- | :--- | :--- | :--- |
| **AND-001** | `AssistantActivity` unregistered in Manifest | **P0 Blocker** | Register `AssistantActivity` with `ACTION_ASSIST` intent filter in `AndroidManifest.xml`. | Low |
| **AND-002** | Custom config plugins missing from `app.json` | **P0 Blocker** | Add `./plugins/withVoiceAgentService.js` and `./plugins/withLlamaCpp.js` to `app.json`. | Low |
| **AND-003** | WorkManager absence for model downloads | **P1 High** | Replace raw `Thread`s in `expo-background-downloader` with Android `WorkManager` and `CoroutineWorker`. | High |
| **AND-004** | Missing Manifest in `expo-voice-service` | **P1 High** | Add `src/main/AndroidManifest.xml` to `modules/expo-voice-service` declaring `VoiceForegroundService`. | Medium |
| **AND-005** | Fallback SDK 37 in `expo-agent-tools` | **P2 Medium** | Update fallback `compileSdkVersion` and `targetSdkVersion` to 35 in module build.gradle. | Low |
| **AND-006** | Adreno 600 OpenCL crash guard missing | **P2 Medium** | Add Adreno 600 series blocklist to `HardwareAccelerationDetector.ts`. | Low |

---

## 9. Remediation Verification Status

| ID | Issue | Severity | Status | Verification Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **AND-001** | `AssistantActivity` unregistered in Manifest & missing intent extras | **P0 Blocker** | **Resolved** | Declared in `AndroidManifest.xml:120-130` with `android:showWhenLocked="true"` and `android:turnScreenOn="true"`; `AssistantActivity.kt` programmatically calls `setShowWhenLocked(true)` and `setTurnScreenOn(true)` for API 27+, sets `Intent.ACTION_ASSIST` and passes `"com.localagent.extra.ASSISTANT_INVOCATION" = true` to trigger `dispatchAssistantInvocation()` in `MainActivity`. |
| **AND-002** | Custom config plugins missing from `app.json` | **P0 Blocker** | **Resolved** | Added `"./plugins/withLlamaCpp.js"` to `"plugins"` in `app.json` for NDK filter generation. `withVoiceAgentService.js` remains intentionally excluded per intentional removal of `SYSTEM_ALERT_WINDOW` overlay services (enforced by `tests/settings-presentation.test.ts`). |
| **AND-003** | WorkManager absence for model downloads | **P1 High** | **Resolved** | Added `androidx.work:work-runtime-ktx:2.9.1` to `expo-background-downloader/android/build.gradle` and `android/app/build.gradle`; implemented `ModelDownloadWorker.kt` (`CoroutineWorker`) with `NetworkType.UNMETERED` and `RequiresStorageNotLow` constraints. Fixed thread concurrency race in `DownloadRegistry.kt` so WorkManager downloads do not trigger conflicting raw threads, supported graceful constraint interruption via `isStopped`, and bridged `enqueueWorkManager` into `DownloadManager.ts`. |
| **AND-004** | Missing Manifest declaration in `expo-voice-service` | **P1 High** | **Resolved** | Declared `VoiceForegroundService` with `foregroundServiceType="microphone"` in `modules/expo-voice-service/android/src/main/AndroidManifest.xml`. |
| **AND-005** | Fallback SDK 37 in build.gradle files | **P2 Medium** | **Resolved** | Updated fallback `compileSdkVersion` and `targetSdkVersion` from invalid `37` to valid Android 15 `35` across `expo-agent-tools`, `expo-background-downloader`, and `expo-apk-updater`. |
| **AND-006** | Adreno 600 OpenCL crash guard missing | **P2 Medium** | **Resolved** | Implemented regex detection `/adreno\s*(?:\(tm\)\s*)?6\d\d/i` in `HardwareAccelerationDetector.ts` to disable vulnerable GPU layers and fallback safely to CPU Vector Engine. |
