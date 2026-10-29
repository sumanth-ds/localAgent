# System Architecture Specification

**Document ID:** DOC-ARCH-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Principal Systems Architect  
**Classification:** Core Engineering Specification  
**Platform:** Android 11+ (API 30+)  
**App Framework:** Expo SDK 58 (`expo@58.0.5`) | React Native 0.76+ (Hermes Engine)  
**Native Architecture:** Expo Modules API | Android NDK C++20 | Kotlin Coroutines  
**Runtime:** Expo Development Build (`expo-dev-client`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | Formal 5-layer local-first architecture specification incorporating Expo SDK 58, Expo Modules API, and Expo Development Build vs Expo Go client boundaries. |

---

## 1. Architectural Philosophy & 5-Layer Stack

The system is constructed as a 5-layer decoupled, local-first stack. The language model runtime is treated as an untrusted computation engine that never possesses direct access to Android operating system capabilities or raw storage APIs.

```text
┌────────────────────────────────────────────────────────────────────────┐
│             LAYER 1: PRESENTATION LAYER (EXPO SDK 58 / REACT)          │
│  • Voice Orb Visualizer  • Conversation Timeline  • Memory Explorer    │
│  • Privacy Dashboard     • Model Downloader UI    • Action Modals      │
│  • Expo Go v58.0.5 Simulation Mode Detection (`Constants.appOwnership`)│
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Unidirectional State Flow
┌───────────────────────────────────▼────────────────────────────────────┐
│            LAYER 2: TYPESCRIPT AI ORCHESTRATION ENGINE (HERMES)        │
│  • Conversation State Machine     • Intent Classifier                  │
│  • Prompt Builder & Token Budget  • ReAct Agent Loop                   │
│  • Grammar & Schema Validator     • Local Memory Retriever (BM25/Vec)  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Expo Modules API / JSI TurboModules
┌───────────────────────────────────▼────────────────────────────────────┐
│              LAYER 3: EXPO MODULES & NATIVE BRIDGE INTERFACE           │
│  • expo-local-ai (JSI)   • expo-voice-service (JSI)                    │
│  • expo-agent-tools      • op-sqlite / watermelondb-jsi                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Kotlin Coroutines & Flow
┌───────────────────────────────────▼────────────────────────────────────┐
│            LAYER 4: KOTLIN OS SERVICES & TOOL SUBSYSTEM (ANDROID)      │
│  • VoiceForegroundService (ForegroundServiceType="microphone")         │
│  • AudioRecord Streamer (16kHz PCM) • 3-Tier Security Gatekeeper       │
│  • Android System Tool Providers    • Encrypted SQLite Room Database   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ JNI Native Bindings (C++20 NDK)
┌───────────────────────────────────▼────────────────────────────────────┐
│         LAYER 5: EMBEDDED C++ ACCELERATED INFERENCE KERNELS            │
│  • llama.cpp (LLM Inference)      • Whisper.cpp (Speech-to-Text)       │
│  • Silero-VAD (Voice Activity)    • Piper / Sherpa-ONNX (Text-to-Speech│
│  • Hardware Acceleration: ARM NEON, OpenCL, Vulkan Compute, Android NNAPI│
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Expo SDK 58 Runtime Environments

### 2.1 Expo Development Build (`expo-dev-client`) — Production Target
To support bare-metal C++ NDK execution (`libllama_engine.so`, `libwhisper.so`), low-latency audio capture via `AudioRecord`, and persistent background listening, the application compiles via **Expo Development Build**:
- Built via `npx expo run:android` or EAS Build (`eas build --profile development --platform android`).
- Incorporates custom Expo Modules written in Kotlin and C++20.
- Uses Expo Config Plugins (`plugins/withVoiceAgentService.js`) to inject native service manifests and permissions deterministically.

### 2.2 Expo Go Client (v58.0.5) — UI Prototyping & Mock Simulation Mode
When launched in standard Expo Go v58.0.5:
```typescript
import Constants, { AppOwnership } from 'expo-constants';

export const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

export function getInferenceEngine(): IModelRuntime {
  if (isExpoGo) {
    console.warn("Running in Expo Go v58.0.5: On-device C++ NDK is unavailable. Falling back to Mock Simulation Runtime.");
    return new MockSimulationRuntime();
  }
  return new NativeLlamaRuntime();
}
```
This enables rapid styling, navigation, and visualizer prototyping on any developer workstation without requiring an Android NDK build environment.

---

## 3. High-Level Data Flow Sequence

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Mic as Android AudioRecord
    participant VAD as Silero-VAD (C++)
    participant STT as Whisper.cpp (C++)
    participant Orch as AI Orchestrator (Hermes)
    participant Mem as Memory Store (SQLite)
    participant LLM as llama.cpp (C++)
    participant Tool as Tool Engine (Kotlin)
    participant TTS as Piper TTS (C++)
    participant Spk as AudioTrack (Android)

    User->>Mic: Spoken utterance ("Set alarm for 7 AM")
    Mic->>VAD: Stream 16kHz PCM audio frames
    VAD-->>Mic: Speech detected -> Capture window
    VAD-->>STT: Speech endpoint detected (Silence > 400ms)
    STT->>STT: Offline acoustic & language decode
    STT-->>Orch: Emits text: "Set alarm for 7 AM"
    Orch->>Mem: Query relevant context & preferences
    Mem-->>Orch: Context payload
    Orch->>LLM: Formatted prompt with Tool JSON Schemas
    LLM-->>Orch: Emits Tool Call: {"tool": "set_alarm", "params": {"time": "07:00"}}
    Orch->>Tool: Validate schema & execute tool
    Tool->>Tool: Check permission & invoke AlarmManager
    Tool-->>Orch: Tool Result: {"status": "success", "alarm_id": 104}
    Orch->>LLM: Prompt with Tool Result
    LLM-->>Orch: Emits text: "Alarm set for 7:00 AM."
    Orch->>TTS: Stream sentence text
    TTS->>Spk: Synthesize and stream audio chunks
    Spk-->>User: Spoken audio confirmation
```
