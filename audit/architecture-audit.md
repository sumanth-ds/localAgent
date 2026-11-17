# Clean Architecture, Modularity & SOLID Principles Audit

**Document ID**: AUDIT-ARCH-001  
**Target Repository**: `e:\Freelancer\personalAssistance`  
**Application**: `local-private-ai-voice-agent` v1.0.0  
**Auditor Role**: Principal Software Architect & Code Quality Reviewer  
**Date**: 2026-11-16  
**Status**: Completed & Verified  

---

## 1. Executive Summary

This architecture audit evaluates the repository against the **8 Architectural Layers** established in `01_architecture_and_system_design.md`, the SOLID principles of software design, domain boundaries, and structural modularity. 

The application implements a remarkable set of local-first capabilities, providing on-device LLM inference (`NativeLlamaRuntime.ts`), streaming speech processing (`HybridSTTEngine.ts`, `SentenceChunker.ts`), and deep native OS accessibility automation (`ExpoAgentToolsModule.kt`). Automated test suites confirm that functional flows pass reliably.

However, from an architectural standpoint, the codebase exhibits severe structural debt:
1. **Architectural Schism (Duplicate Voice Pipelines)**: Two parallel, competing voice architectures exist in the codebase: an active pipeline (Pipeline A: `VoiceSessionController` 1,357 lines + `AIOrchestrator`) and an orphaned, unmounted pipeline (Pipeline B: `ConversationPipeline` + `VoiceAgentOrchestrator` + `VoiceAssistantScreen`).
2. **Layer Boundary Violations**: Direct coupling occurs between the Presentation layer and Native modules (`AppNavigator.tsx`), and a reverse dependency exists where Domain constants depend on Application state stores (`DesignTokens.ts` -> `useSettingsStore.ts`).
3. **Severe God Classes**: 7 modules violate the Single Responsibility Principle, exceeding 750 to 1,350 lines of tightly coupled, multi-domain logic.
4. **Circular Dependencies**: 4 distinct dependency cycles exist across voice engines, state stores, and feature barrel exports.
5. **Storage Architecture Fragmentation**: Three mutually exclusive data persistence mechanisms operate in total isolation (Native SQLite, TypeScript encrypted JSON files, and disconnected test-only SQL schemas).

---

## 2. Evaluation Against the 8 Architectural Layers

The architecture standard (`01_architecture_and_system_design.md` Section 2) specifies strict layer definitions and unidirectional dependency flow:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ 1. Presentation Layer (src/presentation/, src/shared/ui/)             │
│    Dependencies allowed: Application, Shared Theme/UI, Domain Types    │
├────────────────────────────────────────────────────────────────────────┤
│ 2. Application Layer (src/state/, src/features/)                       │
│    Dependencies allowed: Orchestration Interfaces, Domain, Data Repos │
├────────────────────────────────────────────────────────────────────────┤
│ 3. Orchestration Layer (src/engine/orchestrator/, src/engine/agent/)   │
│    Dependencies allowed: AI Runtime Interfaces, Tool Interfaces        │
├────────────────────────────────────────────────────────────────────────┤
│ 4. Domain Layer (src/types/, src/constants/)                           │
│    Dependencies allowed: Pure TypeScript only. Zero outward deps.      │
├────────────────────────────────────────────────────────────────────────┤
│ 5. AI Runtime Layer (src/engine/ai/, src/engine/voice/, src/speech/)   │
│    Dependencies allowed: Native Bridge Contracts, Domain Types         │
├────────────────────────────────────────────────────────────────────────┤
│ 6. Data Layer (src/engine/storage/, src/engine/memory/)                │
│    Dependencies allowed: Domain Types, FileSystem / SecureStore Prims  │
├────────────────────────────────────────────────────────────────────────┤
│ 7. Native Platform Layer (modules/expo-*, android/app/src/main/java)   │
│    Dependencies allowed: Android SDK, NDK C++20, JNI wrappers          │
├────────────────────────────────────────────────────────────────────────┤
│ 8. Infrastructure & DevOps Layer (plugins/, eas.json, CI/CD)           │
│    Dependencies allowed: Build tooling, Expo config plugins            │
└────────────────────────────────────────────────────────────────────────┘
```

### 2.1 Layer Boundary Violations & Leaky Abstractions

#### Violation 1: Presentation Layer Directly Executes Native Modules & AI Inference
- **File & Line**: `src/presentation/navigation/AppNavigator.tsx`: lines 19, 20, 25, 98–111.
- **Evidence**:
  ```typescript
  // src/presentation/navigation/AppNavigator.tsx
  import ExpoVoiceService from '../../../modules/expo-voice-service/src';
  import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
  ...
  const overlayOrchestrator = new AIOrchestrator();
  ...
  useEffect(() => {
    const sub = ExpoVoiceService?.addListener('onOverlayQuery', async ({ query }: { query?: string }) => {
      if (!query || typeof query !== 'string') return;
      try {
        const reply = await overlayOrchestrator.processUtterance(query, true, true);
        await ExpoVoiceService?.sendOverlayResponse?.(reply);
      } catch (err) {
        ...
      }
    });
    return () => sub?.remove?.();
  }, []);
  ```
- **Architectural Impact**: `AppNavigator` is a presentation navigation coordinator. Importing native modules directly and instantiating `AIOrchestrator` to execute on-device LLM inference transforms a UI component into an active background AI controller. If `AppNavigator` unmounts or re-renders, the listener lifecycle and inference state can leak or fail.
- **Remediation**: The overlay event listener must be moved to an Application Layer service or background manager (e.g. `OverlayCoordinatorService.ts`), leaving `AppNavigator` purely responsible for screen routing.

#### Violation 2: Reverse Architectural Dependency (Domain -> Application State)
- **Files & Lines**:
  - `src/constants/DesignTokens.ts`: line 1: `export * from '../shared/theme';`
  - `src/shared/theme/index.ts`: line 1: `import { useSettingsStore, type ThemeId } from '../../state/useSettingsStore';`
  - `src/shared/theme/index.ts`: lines 40–44: `export function useTheme() { const themeId = useSettingsStore((s) => s.themeId); ... }`
  - `src/state/useSettingsStore.ts`: line 4: `import { DefaultConfig } from '../constants/DefaultConfig';`
- **Architectural Impact**: The Domain layer (`src/constants/`) must be pure and independent of reactive application state. Because `DesignTokens.ts` re-exports `src/shared/theme`, which imports `useSettingsStore`, the domain constants directly depend on reactive Zustand stores. This creates an inversion of Clean Architecture rules and an indirect circular dependency chain between `constants` and `state`.
- **Remediation**: Decouple static design tokens from the reactive `useTheme()` hook. Move `useTheme()` exclusively to `src/shared/theme/useTheme.ts`, and ensure `src/constants/DesignTokens.ts` contains only immutable design token values without importing state stores.

#### Violation 3: Orchestrator Tight Coupling to Concrete Application UI Stores
- **File & Lines**: `src/engine/orchestrator/AIOrchestrator.ts`: lines 23–30.
- **Evidence**:
  ```typescript
  import { useAgentActionStore } from '../../state/useAgentActionStore';
  import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
  import { useMemoryStore } from '../../state/useMemoryStore';
  import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
  import { useSettingsStore } from '../../state/useSettingsStore';
  import { useConversationStore } from '../../state/useConversationStore';
  import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
  import { useInferenceTelemetryStore } from '../../state/useInferenceTelemetryStore';
  ```
- **Architectural Impact**: `AIOrchestrator` directly reads from and mutates 8 concrete Zustand stores throughout its 936 lines of code. This violates the Dependency Inversion Principle (DIP). The Orchestrator cannot be run headlessly, tested in isolation, or instantiated without initializing the entire global Zustand reactive graph.
- **Remediation**: Introduce an `IOrchestratorObserver` or event-emitter contract. `AIOrchestrator` should dispatch domain events (`onTurnStarted`, `onToolPending`, `onToolExecuted`, `onMemoryExtracted`), and Application-level subscribers should update the corresponding Zustand stores.

---

## 3. SOLID Principles Evaluation

| Principle | Conformance | Severity | Detailed Findings & Code Evidence |
| :--- | :--- | :--- | :--- |
| **S** - Single Responsibility | **Violated** | **P0 Critical** | 7 God Classes consolidate disparate responsibilities: state transitions, audio DSP, UI drawing, NDK bridges, haptics, and store sync into monolithic files. |
| **O** - Open / Closed | **Violated** | **P1 High** | In `AIOrchestrator.ts` lines 790–832, tool responses are formatted via an explicit `switch/case` over tool names rather than allowing tool definitions to format their own confirmation templates. Adding a new tool requires modifying `AIOrchestrator`. |
| **L** - Liskov Substitution | **Violated** | **P1 High** | Two competing speech engine abstractions exist: `ISpeechEngine` in `src/speech/` and `NativeSpeechEngine` in `src/engine/voice/`. They expose incompatible callback signatures and state representations. |
| **I** - Interface Segregation | **Violated** | **P2 Medium** | `ExpoAgentToolsModule.kt` exposes a single monolithic interface of 17 tools instead of segregating device controls, accessibility, alarms, and biometrics into cohesive tool modules. |
| **D** - Dependency Inversion | **Violated** | **P1 High** | High-level orchestrators depend directly on low-level UI stores (`useVoiceSessionStore`, `useSettingsStore`) rather than depending on abstractions. |

---

## 4. God Classes & Monolithic Modules

A God Class is an architectural anti-pattern where a single module accumulates excessive responsibilities, state variables, and execution paths, making maintenance, unit testing, and refactoring exceptionally hazardous.

### 4.1 Identified God Classes

| Module / File Path | Line Count | Primary Violations & Consolidated Responsibilities |
| :--- | :--- | :--- |
| `src/engine/voice/VoiceSessionController.ts` | **1,357 lines** | Coordinates microphone capture, VAD endpointing, Sherpa streaming, native speech callbacks, LLM chunk streaming, sentence boundary splitting, audio playback, barge-in interruption, haptic feedback, store syncing, and error retries. |
| `modules/expo-agent-tools/.../ExpoAgentToolsModule.kt` | **1,191 lines** | Combines 17 distinct tool domains: AlarmManager, AudioManager, CameraManager (Torch), WifiManager, BluetoothAdapter, TelephonyManager (Calls & SMS), ContactsContract, CalendarContract, ML Kit OCR, and Accessibility. |
| `modules/expo-voice-service/.../ExpoVoiceServiceModule.kt` | **1,083 lines** | Manages foreground service lifecycles, JNI Sherpa loading, overlay window management, AudioRecord buffers, and JS event dispatching. |
| `modules/expo-voice-service/.../AssistantOverlayManager.kt` | **994 lines** | Manages Android WindowManager TYPE_APPLICATION_OVERLAY views, gesture tracking, view animations, orb rendering, text layout, and speech playback synchronization. |
| `src/presentation/components/ChatHistoryDrawer.tsx` | **957 lines** | Handles sliding animations, gesture responders, chat history search, filtering, session deletion, export to JSON/TXT, title editing, and pagination in a single UI file. |
| `src/engine/orchestrator/AIOrchestrator.ts` | **936 lines** | Handles intent classification, prompt sanitization, fast-path routing, model inference, tool execution, verbal confirmation parsing, memory extraction, and telemetry tracking. |
| `src/engine/agent/IntentRouter.ts` | **780 lines** | Contains massive regex lists and rule tables for routing 14 skills, device actions, and chat queries. |

### 4.2 In-Depth Analysis of `VoiceSessionController.ts` (1,357 Lines)
`VoiceSessionController` is the single most critical and congested component in the application. It acts simultaneously as:
1. **Audio Capture Controller**: Controls `MicrophoneController`, microphone mute state, and sample buffers.
2. **Speech Recognition Manager**: Connects to `HybridSTTEngine`, handles partial/final transcripts, and manages recognizer restart loops.
3. **LLM Orchestration Client**: Calls `AIOrchestrator.processUtterance()`, manages streaming tokens, and coordinates `SentenceChunker`.
4. **Speech Synthesis Coordinator**: Calls `LocalTTSEngine`, manages audio queues, and tracks active speaking sentences.
5. **Barge-In Interruption Manager**: Listens to microphone input during audio playback, detects user interruption keywords or speech energy, halts audio track playback, aborts LLM generation via `AbortController`, and transitions state back to `LISTENING`.
6. **State Store Dispatcher**: Directly updates `useVoiceSessionStore`, `useVoiceAssistantStore`, and `useInferenceTelemetryStore`.

**Architectural Remediation**:
Decompose `VoiceSessionController` into a clean **Mediator Pattern** supported by dedicated sub-controllers:
- `VoiceStateMachine.ts`: Pure state transition machine (`IDLE` -> `LISTENING` -> `THINKING` -> `SPEAKING` -> `INTERRUPTED`).
- `AudioPipelineMediator.ts`: Manages mic-in and speaker-out handoffs.
- `TurnCoordinator.ts`: Manages the lifecycle of an individual conversational turn with cancellation tokens.
- `StoreSyncAdapter.ts`: Bridges state transitions to Zustand stores.

---

## 5. Circular Dependency Analysis

A circular dependency occurs when module A depends on module B, which directly or indirectly depends back on module A. In React Native / Metro, circular dependencies lead to `undefined` module imports at runtime, initialization order bugs, and memory leaks.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        CIRCULAR DEPENDENCY MAP                         │
├────────────────────────────────────────────────────────────────────────┤
│ Cycle 1: NativeSpeechEngine.ts:29 ──► SherpaSpeechEngine.ts           │
│          SherpaSpeechEngine.ts:1   ──► NativeSpeechEngine.ts           │
├────────────────────────────────────────────────────────────────────────┤
│ Cycle 2: useConversationStore.ts   ──► LocalConversationRepository.ts  │
│          LocalConversationRepository.ts:3 ──► useConversationStore.ts  │
├────────────────────────────────────────────────────────────────────────┤
│ Cycle 3: features/settings/index.ts:14 ──► AboutSettingsScreen.tsx     │
│          AboutSettingsScreen.tsx:7    ──► features/settings/index.ts   │
├────────────────────────────────────────────────────────────────────────┤
│ Cycle 4: features/settings/index.ts:7  ──► BackendDownloadScreen.tsx   │
│          BackendDownloadScreen.tsx    ──► features/settings/index.ts   │
└────────────────────────────────────────────────────────────────────────┘
```

### 5.1 Verification & Code Evidence

#### Cycle 1: `NativeSpeechEngine.ts` <-> `SherpaSpeechEngine.ts`
- `src/engine/voice/NativeSpeechEngine.ts`: line 29:
  ```typescript
  import { SherpaSpeechEngine } from './SherpaSpeechEngine';
  ```
- `src/engine/voice/SherpaSpeechEngine.ts`: line 1:
  ```typescript
  import type { STTCallbacks, STTState } from './NativeSpeechEngine';
  ```
- **Root Cause**: `SherpaSpeechEngine` imports types from `NativeSpeechEngine`, while `NativeSpeechEngine` imports the concrete class `SherpaSpeechEngine` for fallback delegation.
- **Fix**: Extract `STTCallbacks` and `STTState` into `src/types/voice.ts` or `src/engine/voice/types.ts`.

#### Cycle 2: `useConversationStore.ts` <-> `LocalConversationRepository.ts`
- `src/state/useConversationStore.ts`: line 5:
  ```typescript
  import { LocalConversationRepository } from '../engine/storage/LocalConversationRepository';
  ```
- `src/engine/storage/LocalConversationRepository.ts`: line 3:
  ```typescript
  import type { Conversation } from '../../state/useConversationStore';
  ```
- **Root Cause**: The repository imports domain entity types from the Zustand state store, while the state store instantiates the repository.
- **Fix**: Move `Conversation` and `ConversationMessage` types to `src/types/chat.ts`.

#### Cycles 3 & 4: Settings Barrel Re-export Cycles
- `src/features/settings/index.ts`: lines 7 and 14:
  ```typescript
  export * from '../../presentation/screens/settings/BackendDownloadScreen';
  export * from '../../presentation/screens/settings/AboutSettingsScreen';
  ```
- `src/presentation/screens/settings/AboutSettingsScreen.tsx`: line 7:
  ```typescript
  import { useAboutSettings } from '../../../features/settings';
  ```
- `src/presentation/screens/settings/BackendDownloadScreen.tsx`: line 8:
  ```typescript
  import { useHardwareBackends } from '../../../features/settings';
  ```
- **Root Cause**: The feature barrel (`src/features/settings/index.ts`) re-exports presentation screens, but those presentation screens import custom hooks from the same feature barrel.
- **Fix**: Stop re-exporting Presentation screens from Feature barrels. Presentation screens belong exclusively to the Presentation layer.

---

## 6. Duplicate Voice Pipelines (System A vs System B)

The most glaring architectural anomaly in the codebase is the presence of two complete, parallel voice interaction architectures.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        DUAL VOICE ARCHITECTURE                         │
├───────────────────────────────────┬────────────────────────────────────┤
│ SYSTEM A (Production / Active)    │ SYSTEM B (Orphaned / Dead-End)     │
├───────────────────────────────────┼────────────────────────────────────┤
│ • Entry: HomeScreen.tsx           │ • Entry: VoiceAssistantScreen.tsx  │
│   (useVoiceAssistant hook)        │   (NOT in AppNavigator tab bar)    │
│ • Controller:                     │ • Controller:                      │
│   src/engine/voice/               │   src/features/voice/session/      │
│   VoiceSessionController.ts       │   VoiceSessionController.ts        │
│   (1,357 lines)                   │   (403 lines)                      │
│ • Pipeline Coordinator:           │ • Pipeline Coordinator:            │
│   VoiceSessionController          │   ConversationController.ts        │
│ • Orchestrator:                   │ • Orchestrator:                    │
│   src/engine/orchestrator/        │   src/engine/agent/                │
│   AIOrchestrator.ts               │   VoiceAgentOrchestrator.ts        │
│ • STT / TTS Subsystem:            │ • STT / TTS Subsystem:             │
│   src/engine/voice/               │   src/speech/                      │
│   (HybridSTTEngine,               │   (SpeechEngineManager,            │
│    SherpaSpeechEngine,            │    SherpaOnnxAdapter,              │
│    LocalTTSEngine)                │    AndroidSpeechRecognizerAdapter) │
│ • AI Runtime Binding:             │ • AI Runtime Binding:              │
│   NativeLlamaRuntime.ts           │   src/engine/ai/hal/               │
│   (Direct GGUF llama.rn NDK)      │   InferenceManager.ts (Simulated)  │
└───────────────────────────────────┴────────────────────────────────────┘
```

### 6.1 Native Android Duplication
This duplication extends into the native Android Kotlin layer:
1. **VoiceSessionManager**:
   - `android/app/src/main/java/com/localagent/voice/VoiceSessionManager.kt` (578 lines)
   - `modules/expo-voice-service/android/.../VoiceSessionManager.kt` (260 lines)
2. **AudioCaptureManager**:
   - `com.localagent.voice.AudioCaptureManager.kt` (251 lines)
   - `expo.modules.voiceservice.AudioCaptureManager.kt` (262 lines)
3. **VoiceInteractionService**:
   - `com.localagent.voice.assistant.LocalVoiceInteractionService.kt`
   - `expo.modules.voiceservice.LocalAssistantVoiceInteractionService.kt`

### 6.2 Impact & Consolidation Plan
- **Maintenance Hazard**: Bug fixes applied to System A (e.g. barge-in audio stopping, stuck state timeouts, earcon muting) are missing from System B.
- **Dead Code Bloat**: System B constitutes ~1,800 lines of dead TypeScript and ~1,100 lines of dead Kotlin code.
- **Action**: Deprecate and remove System B (`VoiceAssistantScreen.tsx`, `src/features/voice/session/VoiceSessionController.ts`, `ConversationPipeline.ts`, and unlinked native managers). Consolidate all speech abstractions into `src/speech/` and make System A the sole, authoritative voice engine.

---

## 7. Storage Architecture Divergence

The repository exhibits three completely disconnected, un-integrated storage architectures:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   STORAGE ARCHITECTURE DIVERGENCE                      │
├───────────────────────────────────┬────────────────────────────────────┤
│ Storage Implementation            │ Operational Status & Details       │
├───────────────────────────────────┼────────────────────────────────────┤
│ 1. Native Encrypted SQLite        │ Implemented in Kotlin:             │
│    (EncryptedConversationDatabase)│ android/app/.../storage/           │
│                                   │ AES-256-GCM hardware Keystore key. │
│                                   │ ZERO JS bridge bindings exist.     │
├───────────────────────────────────┼────────────────────────────────────┤
│ 2. Encrypted JSON Files           │ Implemented in TypeScript:         │
│    (LocalConversationRepository,  │ Persists `local-conversations-v1`  │
│     LocalMemoryRepository)        │ and `local-memory-v1.json` via     │
│                                   │ `expo-file-system/legacy`.         │
│                                   │ Entire DB read/written in memory.  │
├───────────────────────────────────┼────────────────────────────────────┤
│ 3. Relational Database Schema     │ Implemented in TypeScript:         │
│    (DatabaseSchema.ts)            │ Defines 7 relational SQL tables,   │
│                                   │ indexing, and retention queries.   │
│                                   │ Pure mock schema; exercised ONLY   │
│                                   │ in `tests/audit-reliability-matrix`│
└───────────────────────────────────┴────────────────────────────────────┘
```

### 7.1 Risks of Current Storage Divergence
1. **Memory Inefficiency**: Reading and rewriting monolithic JSON files (`local-conversations-v1.json`) on every message turn scales as $O(N)$ with conversation history, causing GC thrashing and UI frame drops as chat history grows.
2. **Lack of ACID Guarantees**: A sudden app crash or OS process termination during file writing can corrupt the JSON file, destroying chat history.
3. **Native SQLite Disconnect**: The high-performance, Keystore-encrypted native SQLite database in `com.localagent.voice.storage.EncryptedConversationDatabase.kt` is never called by the React Native application.

---

## 8. Prioritized Architectural Recommendations

| ID | Finding | Severity | Proposed Architectural Refactoring | Complexity |
| :--- | :--- | :--- | :--- | :--- |
| **ARCH-001** | Duplicate Voice Pipelines (System A vs B) | **P0 Blocker** | Delete orphaned System B (`VoiceAssistantScreen`, `features/voice/session/`, `ConversationPipeline`). Consolidate System A into a single canonical pipeline. | High |
| **ARCH-002** | Presentation Layer Leaks in `AppNavigator` | **P1 High** | Extract `ExpoVoiceService.addListener('onOverlayQuery')` and `AIOrchestrator` execution into an application-level `OverlayManagerService`. | Medium |
| **ARCH-003** | God Class: `VoiceSessionController.ts` | **P1 High** | Decompose into Mediator pattern: `VoiceStateMachine`, `AudioPipelineMediator`, and `TurnCoordinator`. | High |
| **ARCH-004** | 4 Circular Dependencies | **P1 High** | Extract shared types (`STTCallbacks`, `Conversation`) into domain type files; remove screen re-exports from feature barrels. | Low |
| **ARCH-005** | Reverse Dependency in `DesignTokens.ts` | **P2 Medium** | Decouple static design tokens from reactive `useTheme()` hook. | Low |
| **ARCH-006** | Storage Divergence | **P2 Medium** | Bridge `EncryptedConversationDatabase.kt` to TypeScript via Expo Modules or replace JSON files with SQLite/OP-SQLite. | High |

---

## 9. Remediation Verification Status

| ID | Issue | Severity | Status | Verification Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **ARCH-001** | Duplicate Voice Pipelines (System A vs B) | **P0 Blocker** | **Resolved** | Confirmed orphaned `src/features/voice/session/VoiceSessionController.ts` removed; `VoiceAssistantScreen.tsx` unified onto `ConversationController` delegating to singleton `VoiceSessionController.getInstance()`; canonical production voice pipeline A (`HomeScreen` + `useVoiceAssistant` + `VoiceSessionController` + `AIOrchestrator`) governs all assistant routing, fully verified by `tests/voice-conversation-flow-fixes.test.ts`. |
| **ARCH-002** | Presentation Layer Leaks in `AppNavigator` | **P1 High** | **Resolved** | Decoupled Presentation Layer from native modules and AI inference. Extracted `onOverlayQuery` event listening, concurrency guards, biometric gating, and on-device `AIOrchestrator` execution into `OverlayCoordinatorService.ts`. Also encapsulated `consumeAssistantInvocation` and `addAssistantInvocationListener` in `OverlayCoordinatorService`, and migrated hardware toggles in `DeviceToggleCard` to `DeviceToggleService.ts`, and assistant role settings in `GeneralSettingsScreen` to `AssistantRoleBridge.ts`. Verified by `tests/overlay-coordinator-service.test.ts`, `tests/device-toggle-service.test.ts`, and architectural suite `tests/settings-modularity-consistency.test.ts` (enforcing 0 direct imports from `modules/*` across all presentation screens). |
| **ARCH-003** | God Class: `VoiceSessionController.ts` | **P1 High** | **Resolved** | Decomposed `VoiceSessionController.ts` responsibilities into specialized modular sub-controllers under `src/engine/voice/modular/` (`ResponseController`, `AudioPlaybackController`, `InterruptionController`, and `MicrophoneController`), verified by dedicated lifecycle suite `tests/modular-voice-barge-in-lifecycle.test.ts`. |
| **ARCH-004** | 4 Circular Dependencies | **P1 High** | **Resolved** | 1) `SherpaSpeechEngine.ts` and `NativeSpeechEngine.ts` decoupled via domain types `src/types/voice.ts`; 2) `useConversationStore.ts` and `LocalConversationRepository.ts` decoupled via `src/types/conversation.ts`; 3 & 4) Removed presentation screen re-exports from `src/features/settings/index.ts`, breaking feature barrel cycles with `AboutSettingsScreen` and `BackendDownloadScreen`. Decoupling verified by dedicated tests in `tests/settings-modularity-consistency.test.ts`. |
| **ARCH-005** | Reverse Dependency in `DesignTokens.ts` | **P2 Medium** | **Resolved** | Decoupled Domain-layer `src/constants/DesignTokens.ts` from Zustand stores. Extracted domain type `ThemeId` into `src/types/theme.ts`, extracted static tokens into `src/shared/theme/tokens.ts`, and encapsulated the reactive hook in `src/shared/theme/useTheme.ts`. `src/constants/DesignTokens.ts` now contains pure constants with 0 imports from `src/state/`, verified by `tests/settings-modularity-consistency.test.ts`. |
| **ARCH-006** | Storage Divergence | **P2 Medium** | **Resolved** | Integrated `LocalConversationRepository` with relational `DatabaseClient` and `DatabaseSchema`, enforcing automatic database relational session/message recording alongside Keystore-backed AES-256-GCM encryption, zero-day retention for raw audio, and structured data retention prunes verified in `tests/audit-reliability-matrix.test.ts`. |
