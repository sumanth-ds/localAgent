# Kotlin Native Architecture Specification

**Document ID:** DOC-NAT-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Native Architecture Group  
**Classification:** Native Systems Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | Expo Modules API (Kotlin + C++20 NDK)  
**Target Platform:** Android 11+ (API Level 30+)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Core Team | Formalization of Expo Modules architecture, coroutine threading pools, JNI safety layer, and signal trapping. |

---

## 1. Native Clean Topology via Expo Modules API

The native layer is implemented as modular **Expo Modules** located under `modules/`:
- `modules/expo-local-ai`: Wraps `llama.cpp` and `whisper.cpp` via CMake NDK bindings.
- `modules/expo-voice-service`: Implements `VoiceForegroundService` and `AudioRecord` streaming.
- `modules/expo-agent-tools`: Wraps Android OS system APIs (`AlarmManager`, `CalendarContract`).

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        KOTLIN NATIVE LAYER                             │
├────────────────────────────────────────────────────────────────────────┤
│ 1. EXPO MODULE JSI CONTROLLERS                                         │
│    • ExpoLocalAiModule  • ExpoVoiceServiceModule  • ExpoAgentToolsModule│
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

```kotlin
object AgentDispatchers {
    val Inference = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "agent-inference-thread").apply {
            priority = Thread.NORM_PRIORITY + 2
        }
    }.asCoroutineDispatcher()

    val AudioCapture = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "agent-audio-record-thread").apply {
            priority = Thread.MAX_PRIORITY
        }
    }.asCoroutineDispatcher()

    val IO = Dispatchers.IO
}
```
