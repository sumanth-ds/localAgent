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
# SECTION 2: CORE ARCHITECTURE
# ==============================================================================

# 2.1 System Architecture
write_doc("docs/02_core_architecture/01_system_architecture.md", """# System Architecture Specification

**Document ID:** DOC-ARCH-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Principal Systems Architect  
**Classification:** Core Engineering Specification  
**Target Platform:** Android 11+ (API 30+) | React Native 0.74+ | Kotlin 1.9+ | C++20  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | Formal baseline specification for 5-layer local-first architecture. |

---

## 1. Architectural Philosophy & Topological Overview

The system is constructed as a **5-layer decoupled, local-first stack**. The overarching architectural requirement is **strict process and component isolation**: the language model runtime is treated as an untrusted computation engine that never possesses direct access to Android operating system capabilities or raw storage APIs.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   LAYER 1: REACT NATIVE PRESENTATION                   │
│  • Voice Orb Visualizer  • Conversation Timeline  • Memory Explorer    │
│  • Privacy Dashboard     • Model Downloader UI    • Action Modals      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Unidirectional State Flow
┌───────────────────────────────────▼────────────────────────────────────┐
│               LAYER 2: TYPESCRIPT AI ORCHESTRATION ENGINE              │
│  • Conversation State Machine     • Intent Classifier                  │
│  • Prompt Builder & Token Budget  • ReAct Agent Loop                   │
│  • Grammar & Schema Validator     • Local Memory Retriever (BM25/Vec)  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ High-Speed JSI / TurboModules
┌───────────────────────────────────▼────────────────────────────────────┐
│                   LAYER 3: NATIVE BRIDGE INTERFACE                     │
│  • VoiceBridgeJSI  • ModelBridgeJSI  • ToolBridgeJSI  • StorageBridge  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Coroutines & Kotlin Flow
┌───────────────────────────────────▼────────────────────────────────────┐
│                 LAYER 4: KOTLIN OS SERVICES & TOOL SUBSYSTEM           │
│  • VoiceForegroundService         • AudioRecord Streamer (16kHz PCM)   │
│  • 3-Tier Security Policy Engine  • Android OS Tool Providers          │
│  • Encrypted SQLite Room Database • Android Keystore Key Manager       │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ JNI Native Bindings (C++20)
┌───────────────────────────────────▼────────────────────────────────────┐
│            LAYER 5: EMBEDDED C++ ACCELERATED INFERENCE KERNELS         │
│  • llama.cpp (LLM Inference)      • Whisper.cpp (Speech-to-Text)       │
│  • Silero-VAD (Voice Activity)    • Piper / Sherpa-ONNX (Text-to-Speech│
│  • Hardware Acceleration: ARM NEON, OpenCL, Vulkan Compute, Android NNAPI│
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Layer-by-Layer Functional Breakdown

### 2.1 Layer 1: React Native Presentation Layer
- **Framework:** React Native 0.74+ running the New Architecture (Fabric renderer + Hermes engine).
- **Responsibilities:**
  - Rendering 60fps fluid UI components, including the reactive Voice Orb (canvas-based 3D/shader visualizer reacting to audio energy).
  - Presenting conversational turns with streaming markdown, syntax highlighting, and inline tool execution cards.
  - Presenting confirmation modals for Tier 3 security actions.
  - Providing the administrative interfaces: Model Manager, Privacy Dashboard, Memory Explorer, and Settings.

### 2.2 Layer 2: TypeScript AI Orchestration Engine
- **Framework:** Pure TypeScript module running inside Hermes runtime.
- **Responsibilities:**
  - Manages the top-level conversation state machine (`IDLE` $\\rightarrow$ `LISTENING` $\\rightarrow$ `THINKING` $\\rightarrow$ `ACTING` $\\rightarrow$ `SPEAKING`).
  - Constructs system prompts dynamically based on available context tokens, episodic history, and retrieved memories.
  - Executes the ReAct (Reason + Act) loop with a bounded maximum depth ($N=3$).
  - Validates JSON output emitted by the local LLM against JSON Schema definitions using Ajv / Zod before dispatching to the native layer.

### 2.3 Layer 3: Native Bridge Interface (JSI / TurboModules)
- **Technology:** JavaScript Interface (JSI) enabling C++ pointers to be exposed directly to JavaScript without JSON string serialization overhead.
- **Responsibilities:**
  - Zero-copy audio buffer sharing for real-time visualizers.
  - Asynchronous streaming of generated tokens from native C++ inference threads to Hermes JS engine.
  - Direct synchronous invocation of native encryption and key-derivation methods.

### 2.4 Layer 4: Kotlin OS Services & Tool Subsystem
- **Framework:** Kotlin 1.9+ with Coroutines, StateFlow, and Android Jetpack.
- **Responsibilities:**
  - Runs the Android Foreground Service with continuous audio capture and wakelock management.
  - Executes the 3-Tier Permission and Confirmation Policy Engine.
  - Interfaces with native Android system providers: `CalendarContract`, `AlarmManager`, `NotificationManager`, `CameraManager` (Torch), `Settings.System`.
  - Manages local SQLite storage with SQLCipher encryption.

### 2.5 Layer 5: Embedded C++ Inference Kernels
- **Technology:** Modern C++20 compiled with Android NDK (r26+) targeting `arm64-v8a`.
- **Responsibilities:**
  - Executes quantized GGUF weights using `llama.cpp` optimized with ARM NEON SIMD intrinsics and OpenCL GPU offloading.
  - Transcribes audio frames using `whisper.cpp`.
  - Performs voice boundary detection using `Silero-VAD` ONNX runtime.
  - Synthesizes phonemes to audio waveform using `Piper` C++ runtime.

---

## 3. High-Level Data Flow Pipelines

### 3.1 The End-to-End Voice Interaction Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Mic as Android AudioRecord
    participant VAD as Silero-VAD (C++)
    participant STT as Whisper.cpp (C++)
    participant Orch as AI Orchestrator (TS)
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

---

## 4. Architectural Invariants & Non-Negotiables
1. **Isolated Address Spaces:** The LLM runtime runs in native code; it receives raw text strings and returns raw text strings. It cannot read arbitrary files or network sockets.
2. **Explicit User-in-the-Loop:** No tool classified as Tier 3 (irreversible or data-modifying) may execute without an interactive UI modal confirmation.
3. **Hard Latency Budgets:** Every component in the audio-to-speech chain has a strict deadline. If any component exceeds its deadline, the orchestrator triggers graceful degradation.
""")

# 2.2 Module Architecture
write_doc("docs/02_core_architecture/02_module_architecture.md", """# Module Architecture & Component Decomposition

**Document ID:** DOC-ARCH-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Lead Software Architect  
**Classification:** Modular Design Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Modular Architecture Group | Complete component decomposition, dependency injection graph, and module boundary contracts. |

---

## 1. Modular Package Architecture

The codebase is organized as a monorepo partitioned into discrete, independently testable packages with strict unidirectional dependency boundaries:

```text
android-private-agent/
├── apps/
│   └── mobile/                       # React Native Android Application
│       ├── src/
│       │   ├── presentation/         # UI Screens, Components, Navigation
│       │   ├── state/                # Zustand Global State Stores
│       │   └── hooks/                # Voice & UI React Hooks
├── packages/
│   ├── orchestrator/                 # TypeScript Agent Logic & ReAct Loop
│   ├── schema/                       # Shared JSON Schemas & TypeScript Types
│   ├── memory/                       # Memory Extraction & Retrieval Engine
│   └── bridge-types/                 # JSI / TurboModule Type Definitions
└── native/
    └── android/
        ├── app/                      # Android Application Gradle Module
        ├── core-audio/               # AudioRecord, VAD, & Wake Detection
        ├── core-ai/                  # JNI Bindings for llama.cpp & Whisper
        ├── core-tools/               # Android Tool Implementations
        └── core-storage/             # Room Database & Keystore Management
```

---

## 2. Component Dependency Graph & Inversion of Control

```mermaid
graph TD
    UI[apps/mobile: Presentation] --> State[apps/mobile: State Stores]
    State --> Orch[packages/orchestrator]
    Orch --> Schema[packages/schema]
    Orch --> Mem[packages/memory]
    Orch --> Bridge[packages/bridge-types]
    
    Bridge -.-> NativeBridge[native/android: TurboModules]
    NativeBridge --> CoreAudio[native/android: core-audio]
    NativeBridge --> CoreAI[native/android: core-ai]
    NativeBridge --> CoreTools[native/android: core-tools]
    NativeBridge --> CoreStorage[native/android: core-storage]
    
    CoreAudio -.-> NDK_VAD[C++ Silero-VAD]
    CoreAI -.-> NDK_LLM[C++ llama.cpp]
    CoreAI -.-> NDK_STT[C++ Whisper.cpp]
    CoreAI -.-> NDK_TTS[C++ Piper]
```

### Module Boundary Invariants:
1. `packages/orchestrator` has **zero native dependencies** and can be unit-tested 100% inside a standard Node.js or Jest runtime.
2. `packages/schema` contains pure JSON Schemas and TypeScript interfaces; no runtime dependencies.
3. `native/android/core-tools` interacts only with abstract tool contracts; it does not know about the LLM runtime or token streaming.

---

## 3. Core Module Specifications

### 3.1 `packages/orchestrator` (AI Orchestration Core)
- **Class:** `AgentOrchestrator`
- **Dependencies:** `IMemoryStore`, `IModelRuntime`, `IToolRegistry`, `IAudioPipeline`
- **Responsibilities:**
  - Evaluates user prompt against active system instructions.
  - Manages short-term conversation context window (rolling buffer with token counting).
  - Handles parsing and validation of LLM tool call payloads.
  - Enforces safety iteration boundaries (max 3 ReAct turns per user input).

### 3.2 `native/android/core-audio` (Audio & Speech Subsystem)
- **Component:** `AudioCaptureService` (Android Foreground Service)
- **Responsibilities:**
  - Manages microphone hardware access via `AudioRecord` at 16kHz 16-bit Mono.
  - Directs raw PCM stream to low-power wake-word detection buffer.
  - Runs continuous voice activity detection (VAD) to detect user speech start and silence endpoints.
  - Emits normalized audio chunks to the STT decoding queue.

### 3.3 `native/android/core-ai` (Embedded Inference Kernel)
- **Component:** `NativeInferenceEngine` (Kotlin JNI / C++)
- **Responsibilities:**
  - Manages memory-mapped (`mmap`) weights for GGUF and ONNX models.
  - Coordinates thread allocation (pins inference threads to performance CPU cores).
  - Exposes streaming callback interface (`onTokenGenerated(String token)`).
  - Handles runtime cancellation tokens for immediate user barge-in / interruption.

### 3.4 `native/android/core-tools` (Device Tool Sandbox)
- **Component:** `ToolExecutionCoordinator`
- **Responsibilities:**
  - Maintains registry of available Android tools with metadata (risk level, required permissions).
  - Inspects incoming JSON tool calls against security policies.
  - Dispatches execution to specific tool providers (`AlarmTool`, `CalendarTool`, `NotesTool`).
  - Returns structured, standardized tool result payloads to the orchestrator.
""")

# 2.3 Application Lifecycle Architecture
write_doc("docs/02_core_architecture/03_application_lifecycle_architecture.md", """# Application Lifecycle & Resource Management

**Document ID:** DOC-ARCH-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Systems & Performance Engineer  
**Classification:** Runtime Systems Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Core Team | Formalization of Android lifecycle states, model warm-up, Doze resilience, and memory reclamation. |

---

## 1. Android OS Lifecycle States & Transitions

The application must gracefully survive the aggressive process lifecycle management of the Android operating system (Low Memory Killer / LMK, OEM battery savers, Doze mode).

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        LIFECYCLE STATE MACHINE                         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Cold Launch
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 1. COLD INITIALIZATION                                                 │
│    • Validate Keystore & DB  • Check Storage Space  • Load Settings    │
│    • Initialize Audio Record • Model in Unloaded State                 │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ UI Attached
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. FOREGROUND ACTIVE (Full Interactive Mode)                           │
│    • UI rendered at 60fps    • Model mmapped to RAM                    │
│    • Wake-word active        • Continuous speech ready                 │
└───────────────────┬───────────────────────────────▲────────────────────┘
                    │ App Minimized                 │ App Restored
                    ▼                               │
┌───────────────────────────────────────────────────┴────────────────────┐
│ 3. BACKGROUND STANDBY (Foreground Service Active)                      │
│    • Sticky Notification visible   • Partial WakeLock held             │
│    • Audio pipeline in low-power wake-word detection mode              │
│    • LLM weights: mmap retained but CPU threads suspended              │
└───────────────────┬────────────────────────────────────────────────────┘
                    │ System Enters Deep Doze / Low Memory Pressure
                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. RESOURCE CONSERVATION / EVICTION                                    │
│    • `onTrimMemory(TRIM_MEMORY_RUNNING_CRITICAL)` received             │
│    • LLM context cache discarded   • Model weights unmapped            │
│    • Audio pipeline pauses or switches to low-frequency polling        │
└───────────────────┬────────────────────────────────────────────────────┘
                    │ Process Termination
                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 5. TERMINATED (LMK / Swiped Away)                                      │
│    • SQLite WAL checkpointed • Audio hardware released                 │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Model Loading & Eviction Strategies

Memory footprint management is the most critical constraint on mobile hardware. A 0.5B model in Q4_K_M consumes $\\sim 350\\text{ MB}$ of RAM, while a 1.5B model consumes $\\sim 1.1\\text{ GB}$.

### 2.1 Three-Tier Memory Strategy
1. **Lazy Loading:** Model weights are **not** loaded at application cold launch. The model is initialized upon the first user interaction (touch or wake-word detection).
2. **Memory-Mapped I/O (`mmap`):** Model weights are loaded via `mmap` with `MAP_SHARED`. This allows the Android OS kernel to evict clean pages under memory pressure without swapping or crashing the app.
3. **Inactivity Auto-Unload Timer:** If no conversation occurs for a configurable duration (default: 10 minutes in background, 30 minutes in foreground), the orchestrator releases the model context and unmaps weights to restore RAM to $< 90\\text{ MB}$.

---

## 3. Android Doze Mode & Battery Management

### 3.1 Foreground Service Configuration
To ensure wake-word detection operates when the screen is off, the application registers an Android Foreground Service with type:
```xml
<service
    android:name=".service.VoiceAgentService"
    android:foregroundServiceType="microphone"
    android:exported="false" />
```

### 3.2 Handling Android Doze Mode
- In Deep Doze, network access is suspended (which does not affect this offline app) and CPU wakelocks are throttled.
- The service acquires a `PARTIAL_WAKE_LOCK` with a strict watchdog timer only during active audio processing.
- During idle wake-word monitoring, audio buffers are read in chunks of 100ms to allow the CPU to sleep in low-power states between cycles.
""")

# 2.4 Event & State Management Architecture
write_doc("docs/02_core_architecture/04_event_and_state_management_architecture.md", """# Event & State Management Architecture

**Document ID:** DOC-ARCH-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Frontend & State Systems Architect  
**Classification:** Reactive State Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | State Systems Group | Specification for reactive Zustand stores, Kotlin SharedFlow EventBus, and cross-bridge state synchronization. |

---

## 1. Unified State Architecture Overview

The system maintains state across two execution realms: the **JavaScript Hermes Runtime** (React Native UI & Orchestration) and the **Kotlin Native Runtime** (OS services, audio streams, hardware).

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   JAVASCRIPT REALM (HERMES ENGINE)                     │
│                                                                        │
│  ┌───────────────────────┐             ┌────────────────────────────┐  │
│  │ ConversationStore     │             │ VoiceUIStore               │  │
│  │ • Active Session ID   │             │ • Visualizer Amplitude     │  │
│  │ • Message List        │             │ • Orb State (Pulse/Spin)   │  │
│  │ • Streaming Tokens    │             │ • Mic Energy Level         │  │
│  └───────────┬───────────┘             └─────────────▲──────────────┘  │
│              │                                       │                 │
│              ▼                                       │                 │
│  ┌───────────────────────────────────────────────────┴──────────────┐  │
│  │                 Zustand Global State Manager                     │  │
│  └───────────────────────────────────▲──────────────────────────────┘  │
└──────────────────────────────────────┼─────────────────────────────────┘
                                       │ High-Frequency JSI Events
┌──────────────────────────────────────┼─────────────────────────────────┐
│                   KOTLIN NATIVE REALM (ANDROID OS)                     │
│                                                                        │
│  ┌───────────────────────────────────┴──────────────────────────────┐  │
│  │               Native EventDispatcher (SharedFlow)                │  │
│  │ • onAudioAmplitude(rms: Float)      • onWakeWordDetected()       │  │
│  │ • onSpeechEndpoint()                • onTokenChunk(token: String)│  │
│  │ • onToolExecutionProgress()         • onHardwareThermalWarning() │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. React Native State Stores (Zustand)

### 2.1 `useVoiceSessionStore`
Manages the live voice interaction lifecycle:
```typescript
interface VoiceSessionState {
  status: 'IDLE' | 'LISTENING' | 'TRANSCRIBING' | 'THINKING' | 'EXECUTING_TOOL' | 'SPEAKING';
  partialTranscript: string;
  streamingResponse: string;
  activeToolCall: ToolCallPayload | null;
  error: string | null;
  
  // Actions
  setStatus: (status: VoiceSessionState['status']) => void;
  appendToken: (token: string) => void;
  setPartialTranscript: (text: string) => void;
  resetSession: () => void;
}
```

### 2.2 `useAudioVisualizerStore`
Decoupled high-frequency store updated at 60fps via direct JSI callback:
```typescript
interface AudioVisualizerState {
  rmsLevel: number;        // Normalized 0.0 - 1.0
  frequencyBands: number[]; // 8-band FFT for audio visualizer orb
  isMuted: boolean;
  setAudioMetrics: (rms: number, bands: number[]) => void;
}
```

---

## 3. Native EventBus & Dispatcher (Kotlin)

Native events are dispatched via Kotlin `SharedFlow` with backpressure buffer management to prevent UI thread starvation:
```kotlin
object NativeEventBus {
    private val _eventFlow = MutableSharedFlow<NativeAgentEvent>(
        replay = 0,
        extraBufferCapacity = 64,
        onBufferOverflow = BufferOverflow.DROP_OLDEST
    )
    val eventFlow: SharedFlow<NativeAgentEvent> = _eventFlow.asSharedFlow()

    fun emit(event: NativeAgentEvent) {
        _eventFlow.tryEmit(event)
    }
}
```
""")

# 2.5 Configuration Management
write_doc("docs/02_core_architecture/05_configuration_management.md", """# Configuration Management Architecture

**Document ID:** DOC-ARCH-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Platform Systems Engineer  
**Classification:** Configuration Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Platform Architecture Group | Complete hierarchical configuration schema, hardware-adaptive presets, and hot-reload rules. |

---

## 1. Hierarchical Configuration Architecture

Configuration values are resolved through a **4-tier cascading precedence hierarchy**:

$$\\\\text{Resolved Config} = \\\\text{Defaults} \\\\triangleleft \\\\text{Hardware Profile} \\\\triangleleft \\\\text{User Preferences} \\\\triangleleft \\\\text{Thermal Overrides}$$

```text
┌────────────────────────────────────────────────────────────────────────┐
│ 1. STATIC FACTORY DEFAULTS (Hardcoded Baseline in App Bundle)          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Overridden by
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. HARDWARE-ADAPTIVE PROFILE (Detected at Cold Boot: Low/Mid/High Tier)│
│    • Thread counts  • Quantization preferences  • Context window size  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Overridden by
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 3. USER PREFERENCES (Persisted in Encrypted Storage)                   │
│    • Active Model ID  • Wake phrase  • TTS Speed  • Privacy Toggles    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Dynamically Clamped by
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. RUNTIME THERMAL & BATTERY OVERRIDES (Transient OS Constraints)      │
│    • Thermal Throttling: drops inference threads from 4 to 2           │
│    • Low Battery (<15%): disables background wake-word listening       │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Configuration Schema & Types

```typescript
export interface AppConfiguration {
  system: {
    appVersion: string;
    environment: 'development' | 'production';
    logLevel: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
    hardwareTier: 'LOW' | 'MID' | 'HIGH';
  };
  audio: {
    sampleRate: 16000;
    channels: 1;
    vadSilenceThresholdMs: number; // default: 400ms
    wakeWordSensitivity: number;    // 0.0 - 1.0 (default: 0.65)
    wakeWordEnabled: boolean;
  };
  inference: {
    activeModelId: string;
    threads: number;               // auto-tuned based on CPU cores
    contextWindowTokens: number;   // 2048 default (clamped to 1024 on Low-tier)
    temperature: number;           // default: 0.2
    topP: number;                  // default: 0.95
    maxTokensToGenerate: number;   // default: 512
  };
  tools: {
    tier2AutoApprove: boolean;     // default: true (reversible actions)
    tier3RequireBiometric: boolean;// default: true (high risk actions)
    enabledToolIds: string[];
  };
  privacy: {
    zeroEgressStrict: boolean;    // default: true (blocks all HTTP)
    memoryRetentionDays: number;   // 0 = indefinite
    auditLoggingEnabled: boolean;  // default: true
  };
}
```

---

## 3. Hot-Reloading & Validation Rules
- All user preference changes are validated against the Zod schema before being written to disk.
- Non-disruptive settings (TTS speed, temperature, UI theme) take effect immediately without restarting any service.
- Disruptive settings (switching active LLM, changing wake-word model) trigger a graceful lifecycle reload: ongoing voice turns complete first, the inference engine unmaps current weights, loads the new model file, and re-engages the listener.
""")

print("Section 1 & Section 2 generated successfully.")
