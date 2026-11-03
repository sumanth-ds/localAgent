# Local Private AI Voice Agent — Comprehensive End-to-End System Architecture

**Document ID:** DOC-SYS-001  
**Version:** 3.0.0 (Production-Ready Architecture)  
**Status:** Approved Architecture Baseline  
**Date:** 2026-11-03  
**Platform:** Android 11+ (API 30+) | Expo SDK 58 | React Native 0.88 | Hermes | Kotlin Coroutines | Android NDK C++20  
**Build Target:** Expo Development Build (`expo-dev-client`) via EAS Build; Expo Go v58.0.5 (Mock Simulation Mode)

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | 5-layer local-first stack, Expo SDK 58 boundaries. |
| 2.0.0 | 2026-11-03 | Systems Architecture | Dual-mode triggers, continuous hands-free FSM, initial UI automation design. |
| 3.0.0 | 2026-11-03 | Systems Architecture | **Full Production Audit Remediations:** Decoupled into 5 independent subsystems. Native-owned `VoiceSessionManager` in Kotlin. Decoupled 4-tier state machines (`SessionLifecycle`, `ConversationState`, `AudioEngineState`, `ToolExecutionState`). Hardware AEC (`VOICE_COMMUNICATION` + VoIP audio mode). Pluggable STT/TTS engine registry (`SpeechRecognitionEngine`). Trigger capability abstraction (`VoiceTriggerManager`). Deterministic security policy engine (`ActionPolicyEngine`) with risk tiers. Transactional UI automation (`AutomationTransaction` + condition readiness). Relational database schema (7 tables) and distinct retention policies. Versioned bridge contracts (schemaVersion 1). Turn identity & cancellation propagation (`TurnCoordinator`). Privacy-preserving local diagnostics. |

---

## 1. Executive Overview

The Local Private AI Voice Agent is a **local-first, offline-default** intelligent assistant for Android. All speech recognition (STT), language model inference (LLM), text-to-speech (TTS), semantic memory, and device automation execute **on-device**. There are **no cloud dependencies** and **zero involuntary egress**.

The system supports two primary activation modes:
- **In-App Mode** — Push-to-talk via in-app UI button.
- **Global Mode** — System-wide assist gesture or configurable trigger (evaluated dynamically by `VoiceTriggerManager`).

Neither mode relies on fixed wake words. After activation, the agent enters a continuous, hands-free conversational loop driven by native VAD and full-duplex hardware Acoustic Echo Cancellation (AEC).

---

## 2. High-Level Target Production Architecture

The system is organized into **five decoupled subsystems**, each with its own independent lifecycle, failure boundaries, and state machines:

```mermaid
flowchart TB
    subgraph S1["1. React Native / Expo Presentation Layer"]
        UI_Screen["Voice Assistant Screen & Timeline"]
        UI_Visualizer["Audio Waveform Visualizer"]
        UI_Settings["Settings & Model Manager"]
    end

    subgraph S2["2. Voice Session Runtime (Kotlin Foreground Service)"]
        VSM["VoiceSessionManager (Authoritative Lifecycle)"]
        CSM["Conversation State Machine"]
        VTM["VoiceTriggerManager (Dynamic Capabilities)"]
        TC["TurnCoordinator (Turn IDs & Cancellation)"]
    end

    subgraph S3["3. Audio & Speech Runtime (Kotlin Native)"]
        ACM["AudioCaptureManager (VOICE_COMMUNICATION + AEC)"]
        VAD["LightweightVad (Adaptive Endpointing)"]
        STT_Reg["SpeechEngineRegistry (Android / Sherpa-ONNX)"]
        TTS_Reg["TTS Engine Registry (Native / Piper)"]
        MLM["ModelLifecycleManager (RAM Budget & Eviction)"]
    end

    subgraph S4["4. AI Agent Orchestrator (TypeScript / Hermes)"]
        Orchestrator["Conversation Orchestrator & ReAct Loop"]
        LLM["Local LLM Runtime (llama.rn)"]
        Context["Context Builder & Semantic Memory"]
        Policy["Deterministic ActionPolicyEngine"]
        Gate["Transaction-Bound Confirmation Gate"]
    end

    subgraph S5["5. Android Automation Runtime (Kotlin Accessibility)"]
        TxManager["AutomationSessionCoordinator & Transactions"]
        A11y["AgentAccessibilityService"]
        Readiness["WindowReadinessCondition"]
        Matcher["FastUIMatcher & UIHierarchyInspector"]
        Executor["UIActionExecutor & ActionVerifier"]
    end

    subgraph DataLayer["Local Data & Storage Layer"]
        DB["Encrypted SQLite (7 Relational Tables)"]
        Keystore["Android Keystore AES-256-GCM"]
        ModelStore["Private GGUF/ONNX Model Store"]
        Diagnostics["LocalDiagnosticsManager (Zero PII)"]
    end

    UI_Screen <-->|JSI / TurboModule Events| VSM
    VTM -->|Trigger Event| VSM
    VSM -->|Audio Stream & Endpoint| S3
    S3 -->|Transcribed Text| VSM
    VSM <-->|Events & Text Payloads| Orchestrator
    Orchestrator -->|Proposed Tool Call| Policy
    Policy -->|Validated Action| TxManager
    TxManager -->|Execute & Verify| S5
    VSM -->|Response Chunks| TTS_Reg
```

---

## 3. Subsystem Ownership & Boundaries

| Subsystem | Authoritative Owner | Key Responsibilities | Forbidden Responsibilities |
| :--- | :--- | :--- | :--- |
| **Voice Session Runtime** | Kotlin `VoiceForegroundService` & `VoiceSessionManager` | Session ID, background persistence, audio focus, session cancellation, conversation FSM. | LLM generation, raw UI layout inspection. |
| **Audio Runtime** | Kotlin `AudioCaptureManager` & `AudioEngine` | Microphone capture, hardware AEC/NS, audio track playback, VAD endpointing, barge-in detection. | Business logic, intent classification, tool execution. |
| **Speech Engine Runtime** | Kotlin `SpeechEngineRegistry` | STT engine abstraction (`AndroidSpeechRecognizerEngine`, `SherpaOnnxEngine`), TTS synthesis, model metadata. | Direct accessibility calls, prompt templating. |
| **AI Orchestrator** | TypeScript Engine (`VoiceAgentOrchestrator`) | ReAct reasoning loop, context management, tool proposals, memory retrieval. | Direct Android OS API calls, bypassing security policy. |
| **Security Policy Engine** | Kotlin / TS deterministic gate (`ActionPolicyEngine`) | Risk classification (`LOW`, `MED`, `HIGH`, `DESTRUCTIVE`), permission checks, transaction-bound confirmation gate. | LLM-generated self-authorization. |
| **Automation Runtime** | Kotlin `AgentAccessibilityService` & `AutomationCoordinator` | Window event tracking, condition readiness, hierarchy inspection, atomic tap/type/scroll gestures. | Conversation state, audio capture. |
| **Presentation Layer** | React Native / Expo UI | Visual rendering, haptics, settings screen, manual controls, diagnostic views. | Background service lifecycle, audio focus. |

---

## 4. Decoupled State Machine Architecture

Instead of a single monolithic state machine, the system maintains four distinct, decoupled state models:

### 4.1 Session Lifecycle (`SessionLifecycleState`)
Governs the foreground service and OS background persistence.
```
CREATED ──► INITIALIZING ──► ACTIVE ──► STOPPING ──► TERMINATED
                                 │
                                 └──► FAILED
```

### 4.2 Conversation State Machine (`ConversationState`)
Authoritatively managed in native Kotlin, published to React Native:
```
IDLE ──(Trigger)──► LISTENING ──(Endpoint)──► TRANSCRIBING
  ▲                    ▲                          │
  │                    │ (Barge-in / Next Turn)   ▼
(Inactivity / Stop)    └──────── SPEAKING ◄── PROCESSING
  │                                 ▲             │
  │                                 │             ▼
  └─────────────────────────────────┴── WAITING_FOR_CONFIRMATION
```

* **Continuous Hands-Free Interaction:** Does not return to `IDLE` after speaking. Upon `TTS_COMPLETED`, automatically cycles back to `LISTENING` with a configured silence window (default 7 s inactivity timeout before returning to `IDLE`).
* **Explicit `TRANSCRIBING` State:** Audio capture closed, ASR computing transcript.
* **Explicit `WAITING_FOR_CONFIRMATION` State:** High-risk action gated behind a specific `transactionId`.

### 4.3 Audio Engine State (`AudioEngineState`)
```
STOPPED ──► CAPTURING ──► PLAYING (with Full-Duplex AEC) ──► MUTED
```

### 4.4 Tool Execution State (`ToolExecutionState`)
```
IDLE ──► VALIDATING ──► WAITING_FOR_USER_CONFIRMATION ──► EXECUTING ──► VERIFYING ──► SUCCEEDED / FAILED
```

---

## 5. Turn Identity & Cancellation Propagation (`TurnCoordinator`)

Every conversational interaction is assigned a unique `VoiceTurnContext`:
```typescript
interface VoiceTurnContext {
  sessionId: string;
  turnId: string;
  parentTurnId?: string | null;
  cancelled: boolean;
  createdAt: number;
}
```
* **Cancellation Propagation:** When barge-in occurs or the user speaks a stop phrase ("stop", "cancel"), `cancelCurrentTurn()` is invoked immediately.
* **Late-Result Invalidation:** Stale tokens from an ongoing LLM generation, late tool completions, or queued TTS audio frames verify `validateAsyncResult(turnId)` before execution or playback. Any payload referencing a superseded `turnId` is discarded.

---

## 6. Full-Duplex Audio & Acoustic Echo Cancellation (AEC)

1. **Audio Source:** `AudioRecord` initialized with `MediaRecorder.AudioSource.VOICE_COMMUNICATION`.
2. **Audio Mode:** Native `AudioManager.mode` switched to `MODE_IN_COMMUNICATION` during capture.
3. **Hardware DSP Effects:** Explicitly creates and attaches `AcousticEchoCanceler` and `NoiseSuppressor` to `AudioRecord.audioSessionId`.
4. **Speaker Feedback Guard:** When TTS playback is active, VAD energy threshold is dynamically elevated (+6 dB) to ensure speaker spillover does not trigger false barge-in interruptions.

---

## 7. Pluggable Speech Engine & Model Lifecycle Architecture

1. **Universal STT Interface (`SpeechRecognitionEngine`):**
   * `AndroidSpeechRecognizerEngine`: Platform zero-footprint recognition.
   * `SherpaOnnxEngine`: Local offline ONNX models.
   * `WhisperCppEngine`: Quantized Whisper models when RAM budget permits.
2. **Model Lifecycle & Memory Budgeting (`ModelLifecycleManager`):**
   * Enforces device RAM budget (e.g. 2500 MB max for models).
   * Monitors thermal state (`NORMAL`, `LIGHT`, `MODERATE`, `SEVERE`, `CRITICAL`).
   * Evicts least-recently used models when thermal throttling or memory pressure occurs.
3. **Model Integrity Verification (`ModelIntegrityVerifier`):**
   * Enforces SHA-256 verification against a trusted, signed manifest before loading GGUF or ONNX weights.

---

## 8. Transactional Android Automation & Condition Readiness

### 8.1 Automation Transaction Model
Replaces fragile `pendingContext` with an atomic transaction:
```typescript
interface AutomationTransaction {
  transactionId: string;
  sessionId: string;
  action: string;
  target?: string | null;
  parameters: Record<string, unknown>;
  expectedPackage?: string | null;
  status: 'CREATED' | 'WAITING_FOR_WINDOW' | 'RESOLVING_TARGET' | 'EXECUTING' | 'VERIFYING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
  timeoutMs: number;
  createdAt: number;
}
```

### 8.2 Condition-Driven Window Readiness
Subscribes to `AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED` and polls target UI elements until ready:
* Replaces static sleeps with `WindowReadinessCondition.awaitReadiness`.
* Guarantees target hierarchy is fully laid out before issuing `UI_CLICK` or `UI_TYPE`.

---

## 9. Deterministic Security Policy Engine (`ActionPolicyEngine`)

**The LLM is an untrusted proposer, never the execution authority.**
* **LOW Risk:** `OPEN_APP`, `BACK`, `HOME`, `RECENTS`, `INSPECT_SCREEN`, `UI_SCROLL`. Allowed without confirmation.
* **MEDIUM Risk:** `OPEN_SETTINGS`, `UI_CLICK`, `UI_TYPE`, `PLAY_MEDIA`. Allowed; escalated to HIGH if target matches sensitive/auth keywords (`bank`, `wallet`, `password`, `pin`).
* **HIGH Risk:** `SEND_SMS`, `CALL_PHONE`, `SET_ALARM`, `MODIFY_SETTINGS`. Gated behind explicit voice confirmation strictly bound to a `transactionId`.
* **DESTRUCTIVE Risk:** `DELETE_FILE`, `UNINSTALL_APP`, `CLEAR_DATA`, `FORCE_STOP_APP`. Requires on-device biometric authentication (`BiometricPromptCompat`).

---

## 10. Local Data Architecture & Retention Policies

### 10.1 Relational Schema (7 Tables)
1. `sessions`: `session_id` PK, `created_at`, `ended_at`, `status`.
2. `conversation_turns`: `turn_id` PK, `session_id` FK, `created_at`, `status`.
3. `messages`: `message_id` PK, `turn_id` FK, `role`, `content`, `created_at`.
4. `tool_executions`: `execution_id` PK, `turn_id` FK, `tool_name`, `status`, `created_at`.
5. `tool_results`: `result_id` PK, `execution_id` FK, `result_status`, `result_summary`.
6. `memory_items`: `memory_id` PK, `session_id` FK, `content`, `created_at`.
7. `session_events`: `event_id` PK, `session_id` FK, `event_type`, `created_at`.

### 10.2 Retention Rules
* **Raw Audio PCM Frames:** 0 days (transient in volatile RAM only; never written to persistent disk).
* **Automation Execution Logs & UI Snapshots:** 7 days (automatically pruned via `DatabaseSchema.getPruneSql()`).
* **Diagnostic Metrics:** 14 days (local performance counters).
* **Conversation Messages:** User-configurable retention (preserved for history until explicitly deleted).

---

## 11. Versioned Native Bridge Contracts

Communication over the Expo Modules bridge conforms to schema version 1:
```typescript
interface DeviceActionRequest {
  schemaVersion: 1;
  sessionId: string;
  turnId: string;
  transactionId: string;
  action: string;
  target?: string | null;
  parameters: Record<string, unknown>;
  expectedPackage?: string | null;
  timeoutMs?: number;
}

interface DeviceActionResponse {
  schemaVersion: 1;
  transactionId: string;
  status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'PENDING_CONFIRMATION';
  resultData?: Record<string, unknown>;
  error?: {
    code: BridgeErrorCode;
    message: string;
    retryable: boolean;
  };
}
```

---

## 12. Privacy-Preserving Local Observability (`LocalDiagnosticsManager`)

* Collects structured `VoiceDiagnosticEvent` records locally for troubleshooting.
* Strict PII sanitizer redacts all audio, transcripts, message content, contact names, and screen hierarchies.
* Retained in a local circular buffer with zero involuntary network telemetry.

---

## 13. Production Readiness & Release Checklist

- [x] **Native voice session ownership:** Kotlin `VoiceSessionManager` owns audio and lifecycle.
- [x] **Decoupled state machines:** 4 independent models for session, conversation, audio, and tools.
- [x] **Session & turn identifiers:** `turnId` and `sessionId` track all operations.
- [x] **Cancellation propagation:** Late asynchronous results are safely rejected.
- [x] **Hardware AEC:** Full-duplex audio with `VOICE_COMMUNICATION` + VoIP audio mode.
- [x] **Barge-in reliability:** TTS interruption with speech endpointing and speaker echo elevation.
- [x] **Pluggable STT/TTS:** Universal interfaces supporting platform and offline engines.
- [x] **Trigger capability abstraction:** Modular detection; no blind assumption of power button interception.
- [x] **Deterministic security policy:** `ActionPolicyEngine` gates LLM proposals into risk tiers.
- [x] **Transaction-bound confirmations:** Confirmations strictly bound to specific `transactionId`s.
- [x] **Condition-driven window readiness:** Replaces fixed sleep delays with dynamic settlement checks.
- [x] **Relational data model & retention:** 7 tables with explicit pruning for automation and zero audio storage.
- [x] **Model integrity verification:** Signed manifest and SHA-256 checks before loading weights.
- [x] **Memory budgeting & eviction:** `ModelLifecycleManager` protects against OOM and thermal stress.
- [x] **Versioned bridge contracts:** `DeviceActionRequest` / `Response` with `schemaVersion: 1`.
- [x] **Local observability:** Structured diagnostic events with strict PII filtering.
