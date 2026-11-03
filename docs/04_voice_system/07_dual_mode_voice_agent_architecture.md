# Voice-Enabled AI Agent — Production-Grade Multi-Subsystem System Architecture

**Document ID:** DOC-VOICE-007  
**Version:** 3.0.0 (Production-Ready Architecture)  
**Status:** Approved Architecture  
**Platform:** Android 11+ (API 30+) | Expo SDK 58 | React Native 0.88 | Kotlin Coroutines | JSI/TurboModules  
**Scope:** Decoupled 5-Subsystem Runtime: Native Voice Session, Audio Runtime & AEC, Pluggable Speech Registry, AI Orchestration & Deterministic Security Policy, and Transactional UI Automation.

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | State Systems Group | Baseline voice conversation state machine (wake-word centric). |
| 2.0.0 | 2026-11-03 | Systems Architecture | Dual-mode trigger architecture (PTT + power-button long-press draft). |
| 3.0.0 | 2026-11-03 | Systems Architecture | **Production Redesign:** Complete decoupling of 5 independent subsystems. Native-first `VoiceSessionManager` in Kotlin (guaranteeing background/Doze survival). Decoupled 4-tier state machines (`SessionLifecycle`, `ConversationFSM`, `AudioEngineState`, `ToolExecutionState`). Platform `VOICE_COMMUNICATION` with hardware `AcousticEchoCanceler` (AEC). Pluggable STT/TTS engine registry (`SpeechRecognitionEngine`). Trigger capability abstraction (`VoiceTriggerManager`). Transactional UI automation (`AutomationTransaction` + condition-driven window readiness). Deterministic security policy engine (`ActionPolicyEngine`). |

---

## 1. Architectural Philosophy & Separation of Concerns

The architecture separates the solution into **five decoupled subsystems**, each with its own independent lifecycle, failure boundaries, and state machines:

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ 1. React Native / Expo Presentation Layer                                        │
│ • Voice Assistant UI, Audio Waveforms, Transcripts, User Settings                │
│ • Pure presentation & control surface (does NOT own background lifecycle)        │
└────────────────────────────────────────┬─────────────────────────────────────────┘
                                         │ JSI / TurboModule Events
┌────────────────────────────────────────▼─────────────────────────────────────────┐
│ 2. Voice Session Runtime (Kotlin Native Foreground Service)                      │
│ • VoiceSessionManager: Owns active session ID, cancellation tokens, lifecycle    │
│ • ConversationStateMachine: LISTENING → TRANSCRIBING → PROCESSING → SPEAKING     │
│ • VoiceTriggerManager: PTT, Assistant Role, Tile, Notification, Hardware Gestures│
└──────────────────┬─────────────────────────────────────────────┬─────────────────┘
                   │                                             │
┌──────────────────▼──────────────────────┐   ┌──────────────────▼─────────────────┐
│ 3. Audio & Speech Runtime (Kotlin)      │   │ 4. AI Agent Orchestrator (TS/Core) │
│ • AudioCaptureManager (VOICE_COMM + AEC)│   │ • Conversation Pipeline & ReAct    │
│ • AudioFocus & Hardware NS/AGC          │   │ • Intent Parsing & Tool Proposals  │
│ • Adaptive VAD & Barge-In Coordinator   │   │ • Deterministic ActionPolicyEngine │
│ • Pluggable SpeechEngineRegistry        │   │ • Transaction-Bound Confirmation   │
│   (Android SpeechRecognizer, Sherpa)    │   └──────────────────┬─────────────────┘
└─────────────────────────────────────────┘                      │
                                                                 │ Validated Action
                                              ┌──────────────────▼─────────────────┐
                                              │ 5. Android Automation Runtime (Kot)│
                                              │ • AutomationSession & Transactions │
                                              │ • AgentAccessibilityService        │
                                              │ • Condition-driven Window Readiness│
                                              │ • Hierarchy Inspector & Matcher    │
                                              └────────────────────────────────────┘
```

---

## 2. Subsystem Ownership & Boundaries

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

## 3. Decoupled Multi-Tier State Machine Architecture

Instead of a single monolithic state machine, the system maintains four distinct, decoupled state models:

### 3.1 Session Lifecycle (`SessionLifecycleState`)
Governs the foreground service and OS background persistence.
```
CREATED ──► INITIALIZING ──► ACTIVE ──► STOPPING ──► TERMINATED
                                 │
                                 └──► FAILED
```

### 3.2 Conversation State Machine (`ConversationState`)
Authoritatively managed in native Kotlin, published to React Native.
```
         ┌────────────────────────────────────────────────────────┐
         │                                                        │
         ▼                                                        │
       IDLE ──(Trigger)──► LISTENING ──(Endpoint)──► TRANSCRIBING │
         ▲                     ▲                          │       │
         │                     │ (Barge-in / Next Utter)  ▼       │
      (Inact / Stop)           └──────── SPEAKING ◄── PROCESSING  │
         │                                  ▲             │       │
         │                                  │             ▼       │
         └──────────────────────────────────┴── WAITING_FOR_CONF  │
                                                       │          │
                                                       └──────────┘
```

* **Continuous Hands-Free Interaction:** The system does not return to `IDLE` after speaking. Upon `TTS_COMPLETED`, the session automatically cycles back to `LISTENING` with a configured silence window (default 7 s inactivity timeout before returning to `IDLE`).
* **Explicit `TRANSCRIBING` State:** Audio capture is closed, ASR is computing the transcript.
* **Explicit `WAITING_FOR_CONFIRMATION` State:** A high-risk action is gated behind a specific `transactionId`.

### 3.3 Audio Engine State (`AudioEngineState`)
```
STOPPED ──► CAPTURING ──► PLAYING (with Full-Duplex AEC) ──► MUTED
```

### 3.4 Tool Execution State (`ToolExecutionState`)
```
IDLE ──► VALIDATING ──► WAITING_FOR_USER_CONFIRMATION ──► EXECUTING ──► VERIFYING ──► SUCCEEDED / FAILED
```

---

## 4. Full-Duplex Audio Pipeline & Acoustic Echo Cancellation (AEC)

### 4.1 The Barge-In & Speaker Loopback Problem
During continuous hands-free operation, the device speaker outputs TTS audio while the microphone is capturing. Without hardware AEC, the microphone captures the assistant's own voice, causing VAD to trigger false barge-in interruptions and feeding synthesized speech back into STT.

### 4.2 Production Audio Architecture
1. **Audio Source Selection:** `AudioRecord` is initialized using `MediaRecorder.AudioSource.VOICE_COMMUNICATION`. This tells the Android Audio HAL to engage the telephony/VoIP hardware DSP signal path.
2. **Hardware AEC & Noise Suppression:**
   ```kotlin
   if (AcousticEchoCanceler.isAvailable()) {
       AcousticEchoCanceler.create(record.audioSessionId)?.apply {
           enabled = true
       }
   }
   if (NoiseSuppressor.isAvailable()) {
       NoiseSuppressor.create(record.audioSessionId)?.apply {
           enabled = true
       }
   }
   ```
3. **Audio Routing & Focus:** `AudioManager.requestAudioFocus` using `AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE` with `AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE` or `USAGE_VOICE_COMMUNICATION`.
4. **Playback State Synchronization:** The native `AudioEngine` tracks whether TTS is currently playing. VAD energy thresholds are dynamically elevated by +6 dB during active speaker output as a secondary software guard.

---

## 5. Pluggable Speech Engine Architecture

Speech-to-Text (STT) and Text-to-Speech (TTS) engines are abstracted behind universal interfaces with hardware-aware runtime selection:

### 5.1 Recognition Engine Interface
```kotlin
interface SpeechRecognitionEngine {
    val engineId: String
    suspend fun initialize(config: SpeechEngineConfig): Boolean
    fun startListening(sessionId: String, onResult: (SpeechResult) -> Unit, onError: (String) -> Unit)
    fun processAudioChunk(pcmData: ShortArray, length: Int)
    fun stopListening()
    fun release()
}
```

### 5.2 Supported Engines & Capability Profiles
1. **`AndroidSpeechRecognizerEngine`:** Built-in platform engine (`android.speech.SpeechRecognizer`). Zero APK footprint, hardware-optimized, on-device recognition supported on modern devices (`RecognitionService.EXTRA_PREFER_OFFLINE`).
2. **`SherpaOnnxEngine`:** Local offline ONNX models with customizable acoustic models (Zipformer, Conformer).
3. **`WhisperCppEngine`:** Quantized whisper models (Tiny/Base) for multi-language transcription where RAM > 4 GB.

### 5.3 Hardware Capability-Driven Selection
```
Device Capability Probe (RAM, Chipset, CPU Cores, Android API)
   │
   ├── Low RAM (< 3 GB) or Battery Saver ──► AndroidSpeechRecognizerEngine
   ├── Mid/High RAM, Offline Enforced     ──► SherpaOnnxEngine (Quantized)
   └── User Preference Override           ──► Selected Engine
```

---

## 6. Trigger Capability Abstraction (`VoiceTriggerManager`)

Rather than assuming universal long-press power button interception, trigger management is abstracted into modular capabilities:

```kotlin
data class TriggerCapability(
    val id: String,
    val name: String,
    val available: Boolean,
    val requiresUserSetup: Boolean,
    val setupIntentAction: String? = null
)
```

### Supported Trigger Paths
1. **In-App Push-to-Talk (PTT):** Always available inside app UI.
2. **Assistant Role Trigger (`RoleManager.ROLE_ASSISTANT`):**
   * Registered via `VoiceInteractionService` and `AssistantActivity` with `ACTION_ASSIST`.
   * On modern Android (API 29+), requires user to select the app as default "Digital Assistant App".
3. **Quick Settings Tile (`VoiceAssistantTileService`):** System-wide one-tap access from the Android notification shade.
4. **Ongoing Notification Action:** Persistent foreground service notification providing a "Tap to Speak" action button.
5. **Accessibility / Button Remap Trigger:** Detects hardware key events if granted accessibility capabilities.

---

## 7. Transactional Android Automation & Condition Readiness

### 7.1 Flaw in Prior Design
The previous `PendingUIContext` approach conflated navigation history, tool state, target package, and retry counters, while relying on static sleeps (`300 ms`, `700 ms`, `1500 ms`) that fail on slow devices.

### 7.2 Transaction-Based Automation Model
Every automation request creates an atomic `AutomationTransaction`:

```kotlin
data class AutomationTransaction(
    val transactionId: String = UUID.randomUUID().toString(),
    val sessionId: String,
    val action: String,
    val target: String?,
    val parameters: Map<String, Any?>,
    val expectedPackage: String?,
    val readinessCondition: WindowReadinessCondition?,
    val status: TransactionStatus = TransactionStatus.CREATED,
    val timeoutMs: Long = 5000L,
    val createdAt: Long = System.currentTimeMillis()
)

enum class TransactionStatus {
    CREATED,
    WAITING_FOR_WINDOW,
    RESOLVING_TARGET,
    EXECUTING,
    VERIFYING,
    SUCCEEDED,
    FAILED,
    CANCELLED
}
```

### 7.3 Condition-Driven Window Readiness
Instead of arbitrary delays, the executor subscribes to `AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED` and polls with bounded condition verification:

```kotlin
data class WindowReadinessCondition(
    val expectedPackage: String,
    val expectedElementText: String? = null,
    val expectedViewId: String? = null,
    val timeoutMs: Long = 4000L
)
```
1. `OPEN_APP` dispatches the launch intent.
2. Automation engine waits for `TYPE_WINDOW_STATE_CHANGED` matching `expectedPackage`.
3. Hierarchy is inspected with `forceRefresh = true`.
4. Target element is located via `FastUIMatcher` before executing click/type.
5. If the condition is met, action fires immediately (often < 200 ms). If the window does not settle within `timeoutMs`, transaction fails cleanly with `TIMEOUT_WAITING_FOR_APP_READY`.

---

## 8. Deterministic Security Policy Engine (`ActionPolicyEngine`)

### 8.1 The Security Boundary
**The LLM is an untrusted proposer, never the execution authority.**
All actions proposed by the LLM (or regex NLU) pass through a strict, deterministic security gate before entering the executor:

```
LLM / NLU Tool Call Proposal
             │
             ▼
    Schema Validation (Zod / JSON Schema)
             │
             ▼
    Action Normalization & Canonicalization
             │
             ▼
┌─────────────────────────────────────────────────────────┐
│ ActionPolicyEngine                                      │
│ • Risk Tiering: LOW / MEDIUM / HIGH / DESTRUCTIVE       │
│ • Permission Pre-flight (Contacts, SMS, Phone, A11y)   │
│ • Target Package Allowlists / Denylists                │
└────────────────────────────┬────────────────────────────┘
                             │
            ┌────────────────┴────────────────┐
            ▼                                 ▼
      [Risk ≤ LOW]                     [Risk ≥ HIGH]
    Execute Directly         Bind Transaction to Confirmation Gate
                                              │
                                              ▼
                             Awaiting Voice / Biometric Confirmation
                             (Utterance must match specific transactionId)
```

### 8.2 Risk Tiers & Confirmation Binding
* **LOW:** Read screen, navigate home/back, open public app, get time/weather. No confirmation needed.
* **MEDIUM:** Search YouTube, play music, open messaging chat draft. Voice confirmation prompt if configured.
* **HIGH:** Send SMS, initiate phone call, modify system settings, create calendar event. **Requires explicit voice confirmation** (`"Yes, proceed"`).
* **DESTRUCTIVE:** Clear app storage, uninstall app, delete contacts/files, send money. **Requires on-device biometric authentication** (`BiometricPromptCompat`).

Confirmations are bound strictly to `transactionId`:
If the user says "yes" 10 seconds later after a transaction has expired or cancelled, the confirmation is rejected.

---

## 9. Verification & Failure Recovery Matrix

| Failure Mode | Detection Mechanism | Recovery Action |
| :--- | :--- | :--- |
| **Mic captured by another app** | `AUDIOFOCUS_LOSS` | Pause session, notify UI, transition to `MUTED`/`STOPPED`. Resume on `AUDIOFOCUS_GAIN`. |
| **Speaker acoustic feedback** | Hardware AEC + software threshold elevation | Speaker output cancelled from mic stream; barge-in only triggers on verified user vocal energy. |
| **JS engine background suspended** | Native `VoiceSessionManager` heartbeat | Kotlin service maintains audio session, STT, and command execution independently. |
| **App launch takes > 3 seconds** | `WindowReadinessCondition` timeout | Fails transaction with explicit diagnostic; informs user "App is taking too long to open." |
| **Target UI node ambiguous** | `FastUIMatcher` confidence delta < 0.15 | Agent asks clarifying question ("Did you mean Settings or Camera?") instead of blind clicking. |
| **User says "Stop" while Speaking** | VAD barge-in + stop classifier | Cancels TTS immediately, cancels pending LLM streaming, returns to `LISTENING`. |

---

## 10. Architectural Compliance Checklist

- [x] **Native-first session ownership:** Kotlin `VoiceSessionManager` owns audio and lifecycle.
- [x] **Decoupled state machines:** 4 independent models for session, conversation, audio, and tools.
- [x] **Hardware AEC:** Full-duplex audio with `MediaRecorder.AudioSource.VOICE_COMMUNICATION`.
- [x] **Pluggable STT/TTS:** Universal interfaces supporting both platform and offline Sherpa engines.
- [x] **Trigger abstraction:** Capability-based trigger model with graceful fallbacks.
- [x] **Transactional automation:** `AutomationTransaction` with condition-driven readiness.
- [x] **Deterministic security:** `ActionPolicyEngine` gating LLM outputs before execution.
