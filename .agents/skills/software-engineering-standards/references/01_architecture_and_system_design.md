# Architecture and System Design Standards

## 1. Overview & Core Philosophy

This project implements a **Local-First, Offline-Default Private AI Voice Assistant for Android** with strict separation of concerns, modular boundaries, and zero involuntary cloud dependencies. All architectural decisions must support reliability, sub-second latency, deterministic privacy, and platform lifecycle safety.

---

## 2. Layer Responsibilities & Architectural Boundaries

The codebase is organized into eight distinct layers. Cross-layer calls must respect unidirectional dependency rules: higher-level presentation and application layers depend on domain abstractions, never directly on concrete native or low-level infrastructure.

```text
┌────────────────────────────────────────────────────────────────────────┐
│ Presentation Layer (React Native UI, Components, Screens, Theme)       │
├────────────────────────────────────────────────────────────────────────┤
│ Application Layer (State Stores, Use Cases, Coordinator Workflows)     │
├────────────────────────────────────────────────────────────────────────┤
│ Orchestration Layer (AIOrchestrator, Tool Normalizer, ReAct Loop)     │
├────────────────────────────────────────────────────────────────────────┤
│ Domain Layer (Types, Interfaces, Business Entities, Policy Contracts)  │
├────────────────────────────────────────────────────────────────────────┤
│ AI Runtime Layer (NativeLlamaRuntime, SherpaSpeech, Model Lifecycle)   │
├────────────────────────────────────────────────────────────────────────┤
│ Data Layer (Encrypted SQLCipher, Local Storage, Cache, File IO)        │
├────────────────────────────────────────────────────────────────────────┤
│ Native Platform Layer (Expo Modules, Kotlin, NDK C++20, JNI Bridges)   │
├────────────────────────────────────────────────────────────────────────┤
│ Infrastructure Layer (WorkManager, Background Downloader, OS Services) │
└────────────────────────────────────────────────────────────────────────┘
```

### Layer Definitions & Isolation Contracts

| Layer | Repository Location | Allowed Dependencies | Prohibited Dependencies |
| :--- | :--- | :--- | :--- |
| **Presentation** | `src/presentation/`, `src/shared/ui/` | Application State, Domain Types, Theme Tokens | Direct Native Modules, Direct SQLCipher, Raw LLM Pointers |
| **Application** | `src/state/`, `src/features/` | Domain Interfaces, Engine Singletons, Orchestration | Direct JNI C++ bindings, UI Component rendering |
| **Orchestration** | `src/engine/orchestrator/`, `src/engine/tools/` | Domain Contracts, AI Runtime, Tool Registry | Direct React Native JSX, Native OS View elements |
| **Domain** | `src/types/`, `src/constants/` | Pure TypeScript / Zero external libraries | React Native, Zustand, Native Libraries, File System |
| **AI Runtime** | `src/engine/ai/`, `src/engine/voice/` | Domain Contracts, Native Module Bridges | UI Components, Screen Navigation, Business Stores |
| **Data Layer** | `src/engine/storage/`, `src/engine/memory/` | Domain Contracts, Secure Storage Native Modules | Presentation Layer, Orchestrator, UI Theme |
| **Native Platform**| `modules/expo-*`, `android/` | Android OS SDK, NDK C++20, Expo Module Core | React Hooks, Zustand Stores, UI Presentation |
| **Infrastructure** | `modules/expo-background-downloader/` | Android Services, WorkManager, NotificationManager| Presentation, React Native Component tree |

---

## 3. SOLID & Clean Architecture Engineering Standards

Every component in this repository must strictly adhere to the following principles:

### A. Single Responsibility Principle (SRP)
- **Standard**: Each class, module, or hook must have one, and only one, reason to change.
- **Why it matters**: In an on-device AI voice system, mixing audio capture, transcription, and UI updates in a single module causes race conditions, audio buffer overruns, and unmaintainable state.
- **Implementation**:
  - `VoiceSessionController` coordinates session state transitions; it does *not* render UI or directly invoke C++ audio drivers.
  - `InterruptionController` handles barge-in detection logic only.
  - `AudioPlaybackController` handles audio output stream buffering and queue draining.
- **Anti-Pattern**: God classes like a single 1500-line `VoiceManager.ts` that captures mic input, runs Whisper, calls Llama, plays TTS, and updates React states.

### B. Open/Closed Principle (OCP)
- **Standard**: Modules must be open for extension, but closed for modification.
- **Why it matters**: Adding new on-device tools (e.g., Torch, Calendar, Notes) or local AI models must never require modifying core orchestration logic.
- **Implementation**:
  - Register tools via `ToolRegistry.registerTool(toolDefinition)` adhering to `ITool` interface.
  - New inference engines must implement `IModelRuntime` (`initialize`, `generateResponse`, `unloadModel`).
- **Anti-Pattern**: Using giant `switch (toolName)` statements inside the core orchestrator.

### C. Liskov Substitution Principle (LSP)
- **Standard**: Subtypes must be substitutable for their base types without altering correctness.
- **Why it matters**: On developer devices running in Expo Go (mock mode), `MockSimulationRuntime` must satisfy the exact same interface contract as `NativeLlamaRuntime` without crashing callers.
- **Implementation**:
  - `IModelRuntime` requires uniform method signatures returning `AsyncIterable<string>` or structured results.
- **Anti-Pattern**: Throwing `NotImplementedError` or changing return value shapes when switching between `SherpaSpeechEngine` and `NativeSpeechEngine`.

### D. Interface Segregation Principle (ISP)
- **Standard**: Clients should not be forced to depend on interfaces they do not use.
- **Why it matters**: A tool that only reads battery level should not need an interface that exposes calendar mutation permissions or audio buffer manipulation.
- **Implementation**:
  - Deconstruct monolithic interfaces into narrow contracts: `ITranscriptionSink`, `IAudioOutputSink`, `IToolExecutor`, `IModelLifecycleObserver`.
- **Anti-Pattern**: Passing the entire `AIOrchestrator` instance to a simple UI button component.

### E. Dependency Inversion Principle (DIP)
- **Standard**: High-level modules must not depend on low-level modules; both must depend on abstractions.
- **Why it matters**: Native Android modules (NDK C++ llama.rn, sherpa-onnx) must be mockable and swappable without touching core orchestrator or UI code.
- **Implementation**:
  - `RuntimeFactory.createRuntime(config)` injects the concrete implementation into application stores.
- **Anti-Pattern**: Directly calling `import { initLlama } from 'llama.rn'` inside a React Screen component.

---

## 4. Unidirectional Data Flow & State Management

All state mutations must follow unidirectional data flow via Zustand stores:

```text
[User Action / Voice Input / Sensor Event]
                 │
                 ▼
[Action Dispatcher / Service Call]
                 │
                 ▼
[Engine / Runtime Execution]
                 │
                 ▼
[Zustand Store Mutation (Immutable)]
                 │
                 ▼
[Reactive UI Re-render / Haptic Feedback]
```

### State Store Rules:
1. **Never mutate store state directly**: Always return new object references using immutable spread or functional state updates.
2. **Selective subscriptions**: Components must subscribe only to the specific slices of state they render (e.g., `useVoiceStore(s => s.sessionStatus)`). Never subscribe to entire composite stores.
3. **No business logic in UI components**: Screen components must dispatch actions to stores or engine controllers; screens only handle layout and user event forwarding.

---

## 5. Architectural Anti-Patterns to Avoid

| Anti-Pattern | Description | Remediation |
| :--- | :--- | :--- |
| **Circular Dependencies** | File A imports File B, which imports File A. | Extract shared types or interfaces into `src/types/` or introduce an event bus. |
| **Premature Abstraction** | Creating 4 layers of interfaces for a single 10-line helper. | Keep simple utilities cohesive; only abstract when multiple implementations exist. |
| **Leaky Platform Abstractions**| Exposing Android-specific `Context` or JNI pointers into React Native TS code. | Wrap native logic inside Expo Modules returning clean, serializable JSON or primitives. |
| **Global Mutable State** | Declaring loose `let currentSession = null` outside classes or stores. | Encapsulate mutable state in managed singleton classes or Zustand stores. |

---

## 6. Architecture Review Verification

Before merging any change affecting architecture:
- [ ] Are directory and layer boundaries strictly respected?
- [ ] Are dependencies injected via interfaces rather than tightly coupled singletons?
- [ ] Does `npx madge --circular src/` return zero circular dependencies?
- [ ] Can the feature run in Mock/Expo Go mode without throwing native module missing errors?
- [ ] Is there zero leakage of native platform details into domain contracts?
