# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_doc(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Generated: {rel_path}")

# ==============================================================================
# SECTION 5: ANDROID NATIVE
# ==============================================================================

# 5.1 Kotlin Native Architecture
write_doc("docs/05_android_native/01_kotlin_native_architecture.md", """# Kotlin Native Architecture Specification

**Document ID:** DOC-NAT-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Native Architecture Group  
**Classification:** Native Systems Specification  
**Tech Stack:** Kotlin 1.9+ | Android Jetpack | Coroutines & Flow | Android NDK C++20  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Core Team | Formalization of native package structure, coroutine threading pools, JNI safety layer, and signal trapping. |

---

## 1. Native Architectural Clean Topology

The Kotlin Native layer sits directly between the React Native JSI Bridge and the low-level Android OS APIs / C++ NDK runtimes.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        KOTLIN NATIVE LAYER                             │
├────────────────────────────────────────────────────────────────────────┤
│ 1. TURBOMODULE JSI CONTROLLERS                                         │
│    • VoiceModuleJSI  • InferenceModuleJSI  • ToolsModuleJSI            │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Kotlin Coroutines & Flows
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. DOMAIN MANAGERS & USE CASES                                         │
│    • AudioSessionCoordinator       • AgentSecurityPolicyEngine         │
│    • DeviceToolDispatcher          • ModelLifecycleManager             │
└───────────────────┬───────────────────────────────┬────────────────────┘
                    │                               │
                    ▼                               ▼
┌───────────────────────────────────────┐ ┌──────────────────────────────┐
│ 3. ANDROID OS PLATFORM INTEGRATIONS   │ │ 4. JNI C++ RUNTIME WRAPPERS  │
│    • AudioRecord / AudioTrack         │ │ • LlamaJniBridge (llama.cpp) │
│    • ForegroundService / WakeLocks    │ │ • WhisperJniBridge (Whisper) │
│    • System Providers (Calendar/Alarm)│ │ • SileroVadJniBridge (VAD)   │
│    • Android Keystore & Room DB       │ │ • PiperTtsJniBridge (Piper)  │
└───────────────────────────────────────┘ └──────────────────────────────┘
```

---

## 2. Dedicated Threading Pools & Coroutines

Inference and continuous audio sampling must never block the Android Main UI Thread or default background worker pools.

```kotlin
object AgentDispatchers {
    // Single-thread dispatcher to serialize native C++ llama.cpp pointer access
    val Inference = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "agent-inference-thread").apply {
            priority = Thread.NORM_PRIORITY + 2
        }
    }.asCoroutineDispatcher()

    // Real-time audio polling thread pinned to high priority
    val AudioCapture = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "agent-audio-record-thread").apply {
            priority = Thread.MAX_PRIORITY
        }
    }.asCoroutineDispatcher()

    // Background disk I/O, SQLite operations, and audit logging
    val IO = Dispatchers.IO
}
```

---

## 3. JNI Native Crash Trapping & Memory Safety
C++ segmentation faults (e.g. invalid memory mapping in llama.cpp) will instantaneously crash the entire Android process without leaving a standard Java stack trace.
- A POSIX signal handler (`sigaction`) intercepts `SIGSEGV`, `SIGBUS`, `SIGFPE`, and `SIGILL`.
- When trapped, the handler captures CPU registers, safely flushes the SQLite WAL log, and gracefully restarts the Kotlin foreground service with a diagnostic flag rather than terminating silently.
""")

# 5.2 Android Service Architecture
write_doc("docs/05_android_native/02_android_service_architecture.md", """# Android Service Architecture Specification

**Document ID:** DOC-NAT-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Platform Engineering Group  
**Classification:** Core Service Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Platform Group | Foreground service lifecycle, sticky notification design, media controls, and crash recovery. |

---

## 1. Foreground Service Implementation

Continuous microphone capture and background wake-word listening require an Android Foreground Service with explicit system notification.

```kotlin
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001
        const val ACTION_STOP_LISTENING = "com.localagent.action.STOP_LISTENING"
        const val ACTION_MUTE_MIC = "com.localagent.action.MUTE_MIC"
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = buildPersistentNotification()
        startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
        return START_STICKY // System will restart service if killed under memory pressure
    }
}
```

---

## 2. Notification UX & Quick Actions

The notification remains pinned in the Android notification drawer:
- **Title:** "Local AI Agent: Active & Listening (Offline)"
- **Subtext:** "Zero bytes egress | 100% on-device private"
- **Actions:**
  - `[Mute Mic]`: Temporarily suspends `AudioRecord` hardware stream.
  - `[Open UI]`: Launches MainActivity with instant voice overlay.
  - `[Shut Down]`: Cleanly unmaps models and shuts down foreground service.
""")

# 5.3 Permission Architecture
write_doc("docs/05_android_native/03_permission_architecture.md", """# Android Permission Architecture

**Document ID:** DOC-NAT-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Security & Permissions Team  
**Classification:** Permission Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Security & Permissions Group | Runtime permission policies, graceful degradation matrix, and just-in-time explanation flows. |

---

## 1. Permission Matrix & Graceful Degradation

| Android Permission | Justification | Minimum API | Consequence if Denied by User |
| :--- | :--- | :--- | :--- |
| `RECORD_AUDIO` | Required for wake-word and voice transcription | API 21 | Voice loop disabled; app defaults to text-only chat UI. |
| `POST_NOTIFICATIONS` | Required for persistent foreground service | API 33 | Background wake-word disabled; voice works only in foreground. |
| `SCHEDULE_EXACT_ALARM`| Required to set precise alarms via voice | API 31 | Alarms default to inexact alarms or prompt system Clock app. |
| `READ_CALENDAR` / `WRITE_CALENDAR` | Required for calendar management tools | API 21 | Calendar tools disabled; AI informs user that permission is needed. |
| `READ_CONTACTS` | Required to look up contact phone numbers/names | API 21 | Contact lookup tool disabled. |

---

## 2. Just-In-Time Permission Request Flow
1. Permissions are **never** requested in bulk during application launch.
2. Only `RECORD_AUDIO` is requested during onboarding.
3. Secondary permissions (`READ_CALENDAR`, `SCHEDULE_EXACT_ALARM`) are requested **just-in-time** when the user first commands an action that requires them (e.g. *"Schedule a meeting tomorrow"*).
""")

# 5.4 Background Execution Architecture
write_doc("docs/05_android_native/04_background_execution_architecture.md", """# Background Execution Architecture

**Document ID:** DOC-NAT-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Power & Background Systems Lead  
**Classification:** Systems Architecture Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Background Systems Group | OEM killer mitigation, Doze mode handling, and WorkManager task scheduling. |

---

## 1. Handling Aggressive OEM Battery Killers

Proprietary Android skins (Xiaomi HyperOS, Samsung OneUI, Huawei EMUI) frequently kill background services regardless of foreground notification state.

### Mitigation Strategies:
1. **Battery Optimization Exemption:** Prompt the user to grant `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.
2. **Auto-Start Configuration Guide:** Provide tailored UI guides directing users to the device's OEM auto-start manager.
3. **Periodic Health Check Watchdog:** A lightweight `PeriodicWorkRequest` scheduled via Android `WorkManager` verifies that the `VoiceForegroundService` is active every 15 minutes and restarts it if killed.

---

## 2. Scheduled Maintenance via WorkManager
- **Daily Memory Vacuuming:** Re-indexes SQLite FTS5 tables and checkpoints WAL files at 3:00 AM while the device is charging.
- **Log Rotation:** Compresses and truncates privacy audit logs older than the user's configured retention threshold.
""")

# 5.5 Device Capability Detection
write_doc("docs/05_android_native/05_device_capability_detection.md", """# Device Capability Detection Specification

**Document ID:** DOC-NAT-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Mobile Hardware Qualification Team  
**Classification:** Hardware Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Hardware Qualification Group | Automatic device tier classification algorithm, SoC profiling, and runtime resource gating. |

---

## 1. Hardware Tier Classification Engine

Upon first launch, the native layer inspects `ActivityManager.MemoryInfo`, `/proc/cpuinfo`, and Android GPU OpenGL/Vulkan capabilities to classify the device into one of three operational tiers:

```kotlin
enum class HardwareTier {
    LOW_TIER,    // < 4GB RAM, or Quad-Core Cortex-A53/A55
    MID_TIER,    // 4GB - 7GB RAM, Octa-Core with Big cores (e.g. SD 778G, Dimensity 8020)
    HIGH_TIER    // >= 8GB RAM, Flagship SoC (e.g. SD 8 Gen 2/3, Dimensity 9300, Tensor G3)
}
```

---

## 2. Dynamic Feature Assignment Matrix

| Feature Parameter | LOW_TIER | MID_TIER | HIGH_TIER |
| :--- | :--- | :--- | :--- |
| **Recommended Model** | SmolLM2-360M (Q4_K_M) | Qwen2.5-0.5B (Q4_K_M) | Llama-3.2-1B / 3B (Q4_K_M) |
| **Context Window Size** | 1,024 tokens | 2,048 tokens | 4,096 tokens |
| **Inference CPU Threads** | 2 threads | 4 threads | 4 - 6 threads |
| **TTS Engine Default** | Android System TTS | Android System / Piper | Piper Neural High-Fi |
| **Continuous Wake Word**| Foreground Only | Foreground & Background| Full Background Listening |
""")

# 5.6 Android Tool Integration
write_doc("docs/05_android_native/06_android_tool_integration.md", """# Android Tool Integration & OS API Wrappers

**Document ID:** DOC-NAT-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Integration & Android APIs Lead  
**Classification:** Tool Bridge Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Native Integration Group | Comprehensive wrappers for AlarmManager, CalendarContract, CameraManager, and Settings. |

---

## 1. Native Tool Execution Registry

All tools inherit from a common Kotlin base class `AndroidToolProvider`:

```kotlin
abstract class AndroidToolProvider(val toolName: String, val securityTier: SecurityTier) {
    abstract fun validateParams(paramsJson: String): Boolean
    abstract suspend fun execute(context: Context, paramsJson: String): ToolResult
}
```

---

## 2. Implemented Tool Adapters

### 2.1 `AlarmToolProvider`
- **Method:** `AlarmClock.ACTION_SET_ALARM` and `AlarmManager.setExactAndAllowWhileIdle()`
- **Parameters:** `hour: Int`, `minutes: Int`, `message: String`, `skipUi: Boolean = true`

### 2.2 `CalendarToolProvider`
- **Method:** Queries and inserts into `CalendarContract.Events` via ContentResolver.
- **Parameters:** `title: String`, `startTimeMs: Long`, `endTimeMs: Long`, `description: String`

### 2.3 `TorchToolProvider`
- **Method:** `CameraManager.setTorchMode(cameraId, enabled)`
- **Parameters:** `enabled: Boolean`

### 2.4 `DeviceStatusToolProvider`
- **Method:** Reads `BatteryManager`, `WifiManager`, and `StatFs` (storage space).
- **Parameters:** None (Read-only, Tier 1)
""")

print("Section 5 generated successfully.")
