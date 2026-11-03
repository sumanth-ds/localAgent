# Local Private AI Voice Agent — Comprehensive End-to-End System Architecture

**Document ID:** DOC-SYS-001  
**Version:** 2.0.0  
**Status:** Engineering Baseline  
**Date:** 2026-11-03  
**Platform:** Android 11+ (API 30+) | Expo SDK 58 | React Native 0.88 | Hermes | Kotlin Coroutines | Android NDK C++20  
**Build Target:** Expo Development Build (`expo-dev-client`) via EAS Build; Expo Go v58.0.5 (Mock Simulation Mode)

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | 5-layer local-first stack, Expo SDK 58 boundaries. |
| 2.0.0 | 2026-11-03 | Systems Architecture | End-to-end specification: dual-mode triggers (push-to-talk + power long-press), continuous hands-free FSM, Accessibility UI automation with context-loss fix, data flows, API contracts, security, deployment. |

---

## 1. Executive Overview

The Local Private AI Voice Agent is a **local-first, offline-default** intelligent assistant for Android. All speech recognition (STT), language model inference (LLM), text-to-speech (TTS), semantic memory, and device automation execute **on-device**. There are **no cloud dependencies** and **zero involuntary egress**.

The system supports two trigger modes:
- **In-App Mode** — Push-to-talk via an in-app UI button.
- **Global Mode** — System-wide via long-press of the power button.

Neither mode uses voice wake-word activation. After the initial trigger, a continuous, hands-free conversational loop runs (`Idle → Listening → Processing → Speaking → Listening`) driven by automatic Voice Activity Detection (VAD), with voice-based confirmations to complete transactions autonomously.

---

## 2. High-Level System Architecture

### 2.1 Five-Layer Decoupled Stack

```mermaid
graph TB
    subgraph L1["LAYER 1 — PRESENTATION (Expo SDK 58 / React Native / Hermes)"]
        L1A[Voice Assistant Screen]
        L1B[Voice Activation Button — Push-to-Talk]
        L1C[Conversation Timeline / Transcript View]
        L1D[Voice Orb Visualizer + Status Indicators]
        L1E[Privacy Dashboard + Model Manager]
        L1F[Settings & Confirmation Modals]
    end

    subgraph L2["LAYER 2 — TYPEScript AI ORCHESTRATION ENGINE (Hermes)"]
        L2A[Conversation State Machine — FSM]
        L2B[Conversation Pipeline — LLM ↔ TTS lifecycle]
        L2C[NLU / Intent Classifier — Zod schemas]
        L2D[ReAct Agent Loop — Tool calling]
        L2E[Confirmation Gate — Yes/No voice transactions]
        L2F[Local Memory Retriever — BM25 / vector-lite]
        L2G[Prompt Builder & Token Budget]
    end

    subgraph L3["LAYER 3 — EXPO MODULES & NATIVE BRIDGE (JSI / TurboModule)"]
        L3A[expo-voice-service — Audio, VAD, STT, TTS]
        L3B[expo-agent-tools — Accessibility, App launcher, Navigation]
        L3C[expo-local-ai — LLM inference bridge (llama.rn)]
        L3D[Encrypted SQLite / op-sqlite JSI]
    end

    subgraph L4["LAYER 4 — KOTLIN OS SERVICES & TOOL SUBSYSTEM (Android)"]
        L4A[VoiceForegroundService — mic foreground service]
        L4B[AgentAccessibilityService — UI automation root]
        L4C[AudioCaptureManager — 16 kHz PCM capture]
        L4D[LightweightVad — Voice Activity Detection]
        L4E[AndroidActionExecutor — OPEN_APP / UI_CLICK / navigation]
        L4F[NavigationController — GLOBAL_ACTION_BACK/HOME/RECENTS]
        L4G[AppLauncher + ActionVerifier — app launch verification]
    end

    subgraph L5["LAYER 5 — EMBEDDED C++ INFERENCE KERNELS (NDK)"]
        L5A[llama.cpp — Local LLM inference (GGUF)]
        L5B[Sherpa-ONNX / Whisper.cpp — Offline STT]
        L5C[Silero-VAD — Voice activity (port)]
        L5D[Piper / Sherpa-ONNX TTS — Offline speech synthesis]
        L5E[Hardware Accel — ARM NEON / Vulkan Compute / NNAPI / CPU fallback]
    end

    L1 -->|Unidirectional state flow (Zustand)| L2
    L2 -->|Expo Modules API / JSI| L3
    L3 -->|Kotlin Coroutines & Flow| L4
    L4 -->|JNI Native Bindings| L5
```

### 2.2 Logical Component Map

```mermaid
graph LR
    subgraph TRIGGER["Trigger Layer"]
        T1[In-App Push-to-Talk Button]
        T2[Power Button Long-Press → AssistantActivity]
    end

    subgraph VOICE["Voice Pipeline"]
        V1[AudioCaptureManager — 16 kHz PCM]
        V2[LightweightVad — Endpointing / Barge-in]
        V3[STT Engine — Sherpa-ONNX / Whisper.cpp]
        V4[TTS Engine — Piper / Sherpa-ONNX]
        V5[AudioPipeline / AudioTrack — Playback + Ducking]
    end

    subgraph BRAIN["AI Orchestration (TypeScript)"]
        B1[VoiceStateMachine — FSM]
        B2[ConversationPipeline — LLM/TTS lifecycle]
        B3[NLU / Intent Classifier]
        B4[VoiceAgentOrchestrator — ReAct loop]
        B5[Confirmation Gate]
    end

    subgraph AUTOMATION["Android Automation (Kotlin)"]
        A1[AgentAccessibilityService — rootInActiveWindow]
        A2[UIHierarchyInspector — Tree + cache]
        A3[FastUIMatcher — NL → node]
        A4[UIActionExecutor — Click/Type/Scroll]
        A5[AndroidActionExecutor — Orchestration + context]
        A6[NavigationController — Global actions]
    end

    subgraph DATA["Data & Storage"]
        D1[Encrypted SQLite — Conversations, Memory]
        D2[Secure Store — Secrets, Settings]
        D3[Model Store — GGUF files, checksums]
    end

    TRIGGER --> VOICE
    VOICE --> BRAIN
    BRAIN --> AUTOMATION
    BRAIN --> DATA
    AUTOMATION --> DATA
```

---

## 3. Technology Stack Breakdown

### 3.1 Frontend (Presentation Layer)

| Component | Technology | Purpose |
| :--- | :--- | :--- |
| UI Framework | React Native 0.88, Expo SDK 58 | Cross-platform UI, Hermes engine |
| Language | TypeScript 5.3, React 19.3 | Type-safe component logic |
| State Management | Zustand 4.5 | Conversation, voice session, settings stores |
| Navigation | react-native-screens, react-native-safe-area-context | Screen stack, safe areas |
| Styling | lucide-react-native, react-native-svg | Icons, vector graphics, voice orb |
| Audio UI | Custom audio visualizer store | Real-time waveform/orb feedback |

**Runtime boundary:** Expo Development Build (`expo-dev-client`) is the production target. Expo Go v58.0.5 runs in **Mock Simulation Mode** (no custom NDK, no foreground mic service).

### 3.2 Backend / On-Device AI (There is no remote backend)

This is a **local-first** system. "Backend" refers to on-device inference and local services.

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| LLM Runtime | llama.rn (llama.cpp GGUF) | On-device LLM inference, tool calling |
| STT | Sherpa-ONNX / Whisper.cpp | Offline speech-to-text |
| TTS | Piper / Sherpa-ONNX TTS | Offline speech synthesis |
| VAD | Silero-VAD port (LightweightVad) | Voice activity detection, endpointing |
| Audio | Android AudioRecord / AudioTrack | 16 kHz PCM capture & playback |
| Acceleration | ARM NEON, Vulkan Compute, NNAPI, CPU fallback | Hardware acceleration with CPU fallback |

### 3.3 Database & Local Storage

| Store | Technology | Purpose |
| :--- | :--- | :--- |
| Conversations | Encrypted SQLite (op-sqlite / SQLCipher) | Chat history, tool results, memory |
| App Settings | expo-secure-store | Encrypted key-value (API keys not used; local config) |
| Models | Private app storage (GGUF) | Downloaded on demand, SHA-256 verified |
| Cache | UI hierarchy cache (1500 ms TTL) | Accessibility node caching |

### 3.4 Infrastructure / Native Android

| Component | Technology | Purpose |
| :--- | :--- | :--- |
| Language | Kotlin 1.9+, Coroutines, Flow | Native services and executors |
| Bridge | Expo Modules API (JSI / TurboModule) | TS ↔ Kotlin communication |
| Services | Foreground Service (microphone type), Accessibility Service | Persistent mic, UI automation |
| Manifest | AndroidManifest.xml | Permissions, intent filters, service declarations |
| Build | Gradle, EAS Build, `expo run:android` | Android APK/AAB production builds |
| Config Plugins | `plugins/withVoiceAgentService.js` | Deterministic manifest/permission injection |

---

## 4. Dual-Mode Trigger Architecture

### 4.1 Mode Comparison

| Attribute | In-App Mode | Global Mode |
| :--- | :--- | :--- |
| Trigger | Push-to-talk UI button tap | Power button long-press |
| Scope | Foreground app only | System-wide, any foreground app |
| Entry component | `VoiceActivationButton.tsx` | `AssistantActivity.kt` (ACTION_ASSIST/VOICE_COMMAND) |
| Service lifecycle | Session-bound to app | `VoiceForegroundService` (sticky, mic type) |
| Wake word | None | None |
| Post-trigger flow | Same continuous FSM | Same continuous FSM |

### 4.2 Trigger Flow (Mermaid)

```mermaid
sequenceDiagram
    actor User
    participant Button as VoiceActivationButton (In-App)
    participant Activity as AssistantActivity (Global)
    participant FSM as VoiceStateMachine (TS)
    participant Svc as VoiceForegroundService (Kotlin)
    participant A11y as AgentAccessibilityService

    Note over User, Button: In-App Mode — Push-to-Talk
    User->>Button: Tap push-to-talk button
    Button->>FSM: emit TOUCH_MIC_PRESSED
    FSM->>FSM: IDLE → LISTENING
    FSM->>Svc: Start AudioCaptureManager + LightweightVad

    Note over User, Activity: Global Mode — Power Button Long-Press
    User->>Activity: Long-press power button
    Android->>Activity: ACTION_ASSIST / VOICE_COMMAND intent
    Activity->>Svc: Start foreground mic service
    Activity->>A11y: Bind accessibility service
    Activity->>FSM: emit TOUCH_MIC_PRESSED (armed listening)
    FSM->>FSM: IDLE → LISTENING

    Note right of FSM: No wake-word engine is instantiated in either path.
```

### 4.3 Manifest Wiring (Global Mode)

`AssistantActivity` is declared with `android:excludeFromRecents="true" android:noHistory="true"` — a translucent shim that never enters recents. It handles `ACTION_ASSIST` and `VOICE_COMMAND` intent filters and binds `AgentAccessibilityService` + `VoiceForegroundService`.

---

## 5. Conversational State Machine — Continuous Hands-Free Loop

### 5.1 FSM Diagram

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> LISTENING: TOUCH_MIC_PRESSED / POWER_LONG_PRESS
    LISTENING --> TRANSCRIBING: VAD_SPEECH_ENDPOINT (silence > 400ms)
    TRANSCRIBING --> THINKING: STT_TRANSCRIPTION_DONE
    THINKING --> EXECUTING_TOOL: TOOL_CALL_DETECTED
    EXECUTING_TOOL --> THINKING: TOOL_EXECUTION_DONE (result)
    THINKING --> SPEAKING: LLM_FIRST_TOKEN
    SPEAKING --> LISTENING: TTS_COMPLETED (await next utterance)
    SPEAKING --> LISTENING: USER_BARGE-IN (interrupt TTS)
    LISTENING --> THINKING: VAD_SPEECH_ENDPOINT (confirmation "Yes"/"No")
    LISTENING --> IDLE: Inactivity timeout (7s) / Stop phrase
    THINKING --> ERROR: Timeout / Failure
    ERROR --> IDLE: Error spoken + Reset
```

### 5.2 State Definitions

| State | Entry | Exit | Behavior |
| :--- | :--- | :--- | :--- |
| IDLE | App launch / Reset | Trigger | Mic armed, dormant orb, no streaming |
| LISTENING | Trigger / TTS_COMPLETED | VAD_SPEECH_ENDPOINT | PCM stream → VAD monitors speech/end |
| TRANSCRIBING | VAD_SPEECH_ENDPOINT | STT_TRANSCRIPTION_DONE | Capture window closed, STT decode |
| THINKING | STT_TRANSCRIPTION_DONE | TOOL_CALL / LLM_FIRST_TOKEN | NLU → LLM → tool decision |
| EXECUTING_TOOL | TOOL_CALL_DETECTED | TOOL_EXECUTION_DONE | AndroidActionExecutor runs action |
| SPEAKING | LLM_FIRST_TOKEN / TOOL_EXECUTION_DONE | TTS_COMPLETED | TTS streams, barge-in allowed |
| ERROR | Failure / Timeout | Reset | Error spoken, return to IDLE |

### 5.3 Voice Confirmation Transaction Flow

```mermaid
sequenceDiagram
    actor User
    participant NLU as NLU / Intent Classifier
    participant Orch as VoiceAgentOrchestrator
    participant TTS as TTS Engine
    participant FSM as VoiceStateMachine
    participant Exec as AndroidActionExecutor

    User->>FSM: "Send message to Mom: I'll be late"
    FSM->>NLU: Transcript → intent=SEND_SMS, requiresConfirmation=true
    NLU-->>Orch: confirmationPrompt="Should I proceed?"
    Orch->>TTS: "Should I proceed?"
    TTS->>User: Spoken confirmation
    TTS->>FSM: TTS_COMPLETED → LISTENING (gate active)
    User->>FSM: "Yes"
    FSM->>NLU: VAD_ENDPOINT → CONFIRM_YES
    NLU-->>Orch: Confirmed
    Orch->>Exec: Execute pending SMS action
    Exec->>Orch: DeviceActionResult success
    Orch->>TTS: "Message sent."
    TTS->>User: Spoken result
    FSM->>FSM: Back to LISTENING
```

---

## 6. Data Flow Diagrams

### 6.1 Voice Turn — End-to-End (In-App or Global)

```mermaid
sequenceDiagram
    actor User
    participant Mic as AudioRecord (16 kHz PCM)
    participant VAD as LightweightVad
    participant STT as Sherpa-ONNX / Whisper.cpp
    participant Orch as ConversationPipeline (TS)
    participant LLM as llama.cpp (GGUF)
    participant Mem as Encrypted SQLite
    participant Exec as AndroidActionExecutor (Kotlin)
    participant A11y as AgentAccessibilityService
    participant TTS as Piper TTS
    participant Spk as AudioTrack

    User->>Mic: Spoken utterance
    Mic->>VAD: Stream PCM frames
    VAD-->>Mic: Speech start detected
    VAD-->>STT: VAD_SPEECH_ENDPOINT (silence >400ms)
    STT->>STT: Offline acoustic + language decode
    STT-->>Orch: Normalized SpeechResult (text)
    Orch->>Mem: Retrieve relevant context
    Mem-->>Orch: Context payload
    Orch->>LLM: Prompt + Tool JSON schemas
    LLM-->>Orch: Tool call JSON or text response
    alt Tool call
        Orch->>Exec: DeviceActionPayload (validated)
        Exec->>A11y: Resolve node / launch app / click
        A11y-->>Exec: UIActionResult
        Exec-->>Orch: DeviceActionResult
        Orch->>LLM: Tool result re-prompt
        LLM-->>Orch: Spoken response text
    end
    Orch->>TTS: Stream sentence
    TTS->>Spk: Synthesize + play audio
    Spk-->>User: Spoken confirmation
    TTS->>Orch: TTS_COMPLETED
    Orch->>VAD: Re-arm (continuous loop)
```

### 6.2 Global UI Automation with Context-Loss Fix

```mermaid
sequenceDiagram
    actor User
    participant NLU as NLU Intent Classifier
    participant Exec as AndroidActionExecutor
    participant A11y as AgentAccessibilityService
    participant Insp as UIHierarchyInspector
    participant Match as FastUIMatcher
    participant Axe as ActionVerifier

    User->>NLU: "Open camera, then click settings"
    NLU->>Exec: OPEN_APP target="camera"
    Exec->>Exec: AppLauncher.launchPackage(com.android.camera)
    Exec->>Axe: verifyAppLaunched (800ms)
    Exec->>A11y: Wait TYPE_WINDOW_STATE_CHANGED → camera pkg (≤3s)
    A11y-->>Exec: Window settled
    Exec->>Exec: pendingContext = {pkg: camera, intended: UI_CLICK "settings"}
    Exec->>Insp: inspectCurrentHierarchy(forceRefresh=true)
    Insp->>A11y: rootInActiveWindow (camera app)
    A11y-->>Insp: Normalized node list
    Insp->>Match: Match "settings button" vs nodes
    Match-->>Exec: Best node (confidence ≥0.70)
    Exec->>A11y: UIActionExecutor.executeAction(CLICK)
    A11y-->>Exec: Tap gesture completed
    Exec-->>NLU: DeviceActionResult success
    NLU-->>User: Spoken confirmation via TTS
```

---

## 7. API Design Patterns

### 7.1 Expo Modules Bridge (TS ↔ Kotlin)

The system uses **Expo Modules API** with JSI/TurboModule for synchronous, low-latency calls from TypeScript to Kotlin.

**Pattern — `registerCallable`:**
```kotlin
// ExpoAgentToolsModule.kt
registerCallable("executeDeviceAction") { action, target, params ->
    AndroidActionExecutor.execute(context, action, target, params)
}
```

```typescript
// TypeScript side
const result: string = await ExpoAgentToolsModule.executeDeviceAction(
  "UI_CLICK", "settings button", JSON.stringify({})
);
const parsed: DeviceActionResult = JSON.parse(result);
```

**Contract:** All cross-boundary messages are **JSON strings** with a stable schema (`DeviceActionPayload` in → `DeviceActionResult` out). The LLM never calls Android APIs directly; it emits structured payloads.

### 7.2 Internal Service Contracts

| Interface | Direction | Payload |
| :--- | :--- | :--- |
| `SpeechResult` | STT → Orchestrator | `{ text, confidence, isFinal, language }` |
| `DeviceActionPayload` | Orchestrator → Executor | `{ action, target, parameters, riskLevel, confidence, requiresConfirmation, confirmationPrompt }` |
| `DeviceActionResult` | Executor → Orchestrator | `{ success, action, target, packageName, verified, message, method }` |
| `VoiceSessionState` | FSM → UI Store | `{ status, partialTranscript, streamingResponse, activeToolName, error }` |

### 7.3 API Design Principles

- **Local-first:** All APIs are in-process or JSI-bound; no HTTP endpoints for core functionality.
- **Structured outputs:** LLM responses validated against Zod schemas before tool dispatch.
- **Fail-safe:** Executor returns structured error results (never throws across the bridge).
- **Idempotent confirmation:** Confirmation actions stored in `ActiveDeviceContext.awaitingConfirmationAction` until resolved.

---

## 8. Security Protocols

### 8.1 Security Guarantees

1. **Zero Cloud Dependencies:** 100% functionality in Airplane Mode. No remote inference, no remote STT/TTS.
2. **Zero Involuntary Egress:** 0 bytes of conversation, audio, or telemetry transmitted off-device.
3. **Local-Only Models:** GGUF models downloaded on demand to private app storage, SHA-256 checksum verified before load.
4. **Encrypted Storage:** Conversations and memory in encrypted SQLite (SQLCipher); settings in `expo-secure-store`.

### 8.2 Permissions Model

| Permission | Purpose | Grant |
| :--- | :--- | :--- |
| RECORD_AUDIO | Microphone capture | Runtime, foreground service type microphone |
| BIND_ACCESSIBILITY_SERVICE | UI automation | User enables in system Settings |
| SYSTEM_ALERT_WINDOW | Overlay UI | Runtime |
| FOREGROUND_SERVICE / MICROPHONE | Persistent voice service | Declared, foreground notification |
| QUERY_ALL_PACKAGES | App resolution | Declared (target app discovery) |
| READ/WRITE_CONTACTS, SMS, CALL_PHONE | Device tools | Runtime per tool category |
| CAMERA | Camera launch via intent | Declared |

**Accessibility Service:** Requires explicit user enablement in Android Settings. Service instance is guarded (`instance != null`) before any UI action; actions fail safely if unavailable.

### 8.3 Tool Security Model

- **Risk levels:** `LOW` / `MEDIUM` / `HIGH` on `DeviceActionPayload`.
- **Confirmation gate:** `HIGH`-risk or `requiresConfirmation` actions require a voice Yes/No turn before execution.
- **Sensitive actions:** Force-stop, settings changes, SMS/calls trigger confirmation prompts.
- **Prompt injection protection:** LLM outputs validated against schema; raw tool results sanitized before re-injection.

### 8.4 Data Protection

- Audio is never persisted to disk; PCM frames exist only in memory during a turn.
- Transcripts stored in encrypted SQLite only with user conversation history enabled.
- No telemetry, crash reporting, or usage analytics transmitted off-device.

---

## 9. Deployment Strategies

### 9.1 Build Targets

| Target | Tooling | Use Case |
| :--- | :--- | :--- |
| Development Build | `npx expo run:android` / EAS `development` | Local dev, full NDK + foreground services |
| QA Build | EAS `qa` | Internal testing, signed |
| Preview Build | EAS `preview` | Stakeholder review |
| Production Build | EAS `production` | Release APK/AAB, minified, ProGuard/R8 |

### 9.2 EAS Profiles (`eas.json`)

Profiles map to `development`, `qa`, `preview`, `production`. The development build includes `expo-dev-client` and custom native modules (`modules/expo-voice-service`, `modules/expo-agent-tools`). Expo Go is **not** used for production due to NDK and foreground-service restrictions.

### 9.3 Android Signing & Release

- Keystore: `keystore.properties` (signing config, not committed).
- Release workflow audits the AAB baseline: native libraries, resources, DEX, assets, models; fails on unapproved model/component additions and size regressions.
- `size-baseline.json` enforces APK size budgets.

### 9.4 Device Compatibility

- Minimum: Android 11 (API 30).
- Foreground service type `microphone` requires Android 10+; `FOREGROUND_SERVICE_MICROPHONE` required API 30+.
- Accessibility Service API 28+ for gesture dispatch; `GLOBAL_ACTION_QUICK_SETTINGS` API 30+.
- Hardware acceleration: ARM NEON / Vulkan Compute / NNAPI with CPU fallback; unsupported devices report CPU only.

### 9.5 Rollout / Simulation Mode

- `Constants.appOwnership === AppOwnership.Expo` → Mock Simulation Mode (UI/UX prototyping, no NDK).
- Development Build → Full on-device runtime.
- Feature flags (`src/config/featureFlags.ts`) gate experimental paths (wake word, GPU backend, etc.).

---

## 10. Component Inventory (Key Files)

**TypeScript / Expo:**
- `src/engine/voice/VoiceStateMachine.ts` — FSM transitions
- `src/features/voice/conversation/ConversationPipeline.ts` — LLM → TTS lifecycle
- `src/features/voice/components/VoiceActivationButton.tsx` — In-App trigger
- `src/features/voice/screens/VoiceAssistantScreen.tsx` — Main voice UI
- `src/state/useVoiceSessionStore.ts` — Conversation status state
- `src/types/deviceAutomation.ts` — `DeviceActionPayload`, `ActiveDeviceContext`
- `src/types/voice.ts` — `ConversationStatus` union
- `src/engine/tools/AndroidActionExecutor` bridge via `modules/expo-agent-tools/src/index.ts`
- `src/config/featureFlags.ts` — Feature toggles

**Android / Kotlin:**
- `android/app/src/main/java/com/localagent/AssistantActivity.kt` — Power-button / assist shim
- `android/app/src/main/AndroidManifest.xml` — Permissions, intent filters, services
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/accessibility/AgentAccessibilityService.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/accessibility/UIHierarchyInspector.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/accessibility/FastUIMatcher.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/accessibility/UIActionExecutor.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/executor/AndroidActionExecutor.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/executor/NavigationController.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/executor/AppLauncher.kt`
- `modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/executor/ActionVerifier.kt`
- `modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/AudioCaptureManager.kt`
- `modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/LightweightVad.kt`
- `modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/VoiceForegroundService.kt`

---

## 11. Recommended Implementation Changes (from current baseline)

1. **FSM:** Add `POWER_LONG_PRESS` event to `VoiceEvent`; make `SPEAKING → TTS_COMPLETED → LISTENING` the default in both modes (remove `isAlwaysOnMode` branch returning to IDLE/ALWAYS_ON). Add confirmation-gate sub-state in Listening.
2. **Accessibility context-loss fix:** Add window-settle barrier (wait `TYPE_WINDOW_STATE_CHANGED` after app launch) and `pendingContext` transaction record in `AndroidActionExecutor`; force hierarchy refresh on UI commands after app launch.
3. **Trigger wiring:** Verify `AssistantActivity` handles `ACTION_ASSIST` without instantiating `WakeWordEngine`; do not arm wake-word in either mode.
4. **VAD:** Ensure `LightweightVad` endpoint (400 ms silence) drives `VAD_SPEECH_ENDPOINT` in both modes; expose barge-in energy gate during `Speaking`.
