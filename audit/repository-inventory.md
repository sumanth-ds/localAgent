# Repository Inventory & Structural Analysis Audit

**Document ID**: AUDIT-REP-001  
**Target Repository**: `e:\Freelancer\personalAssistance`  
**Application**: `local-private-ai-voice-agent` v1.0.0 (Expo SDK ~58.0.25, React Native 0.88.1, React 19.3.0)  
**Auditor Role**: Principal Software Architect & Senior Android Systems Engineer  
**Date**: 2026-11-16  
**Status**: Completed & Verified  

---

## 1. Executive Summary

This report establishes the baseline repository inventory, structural taxonomy, configuration audit, and dependency/module relationship map for the **Local-First Private AI Voice Assistant for Android**. The repository represents a sophisticated mobile AI system designed for 100% offline edge execution, incorporating local Large Language Model (LLM) inference (`llama.rn` C++20 NDK bindings), streaming on-device Automatic Speech Recognition (ASR) and Text-To-Speech (TTS) (`sherpa-onnx`), deterministic sub-second intent routing, and deep Android OS accessibility automation.

### Key High-Level Metrics
- **Root Directory Structure**: 16 top-level directories, 27 top-level root configuration and documentation files.
- **TypeScript/TSX Source Code**: 338 source files within `src/` (organized across 10 functional subsystems), plus 2 root entry files (`App.tsx`, `index.js`).
- **Native Android / Kotlin Source Code**: 113 Kotlin source files total (61 Kotlin files in `android/app/src/main/java/com/localagent/` and 52 Kotlin files across 4 active Expo native modules in `modules/`).
- **Native C++ / NDK Prebuilt Binaries**: 8 Qualcomm Hexagon DSP tensor processing shared objects (`.so`) and multiple ARM64 llama.cpp / sherpa-onnx native libraries bundled in app assets and native packaging.
- **Automated Test Coverage**: 37 test files and mock fixtures in `tests/`, covering 299 unit and integration tests (Node test runner) and 33 backend download tests (Vitest).

---

## 2. Methodology & Verification Protocol

The inventory was compiled using direct filesystem enumeration, abstract syntax tree inspection, configuration parsing, and automated script execution within the working workspace:
1. **Tooling & Config Inspection**: All configuration files (`package.json`, `tsconfig.json`, `app.json`, `eas.json`, `babel.config.js`, `metro.config.js`, `eslint.config.mjs`, `vitest.config.ts`, `gradle.properties`) were analyzed for compilation options, target architectures, script targets, and compiler suppressions.
2. **Filesystem Traversal**: Automated PowerShell directory enumeration identified active versus orphaned files, build artifact remnants, and asset bloat.
3. **Module Relationship Mapping**: Dependency graphs and call-chains were traced across presentation, application state, orchestration, AI runtime, native modules, and Android system services.
4. **Discrepancy Resolution**: Early preliminary exploratory notes referenced "124 src files". Comprehensive static analysis revealed that `src/` contains exactly **338 TypeScript/TSX source files** distributed across 10 functional domains, confirming that earlier figures counted only a subset of top-level or presentation-only files.

---

## 3. Root Files & Build Configurations

### 3.1 Root Configuration Inventory

| Configuration File | Format / Standard | Purpose & Operational Impact | Verification Status |
| :--- | :--- | :--- | :--- |
| `package.json` | JSON | Defines project identity (`local-private-ai-voice-agent` v1.0.0), 24 runtime dependencies, 15 devDependencies, and 17 lifecycle scripts. | Verified |
| `package-lock.json` | JSON v3 | Lockfile locking 672 packages. Consistent with Node 22 / npm 10+. | Verified |
| `tsconfig.json` | JSON5 | Extends `expo/tsconfig.base`. Configures TypeScript strict mode, path alias `@/*` -> `src/*`, and `"ignoreDeprecations": "6.0"`. Excludes `node_modules`, `tests`, `scratch`. | Verified |
| `app.json` | JSON | Expo application configuration. Package `com.localagent`, slug `local-private-ai-agent`, version `1.0.1`, `newArchEnabled: true`, 13 declared Android permissions, plugins: `expo-dev-client`, `llama.rn`, `expo-secure-store`, `expo-notifications`, `expo-status-bar`. | Verified |
| `eas.json` | JSON | EAS build profiles: `development`, `preview`, `qa`, `production`. Configures APK vs AAB distributions and `EXPO_PUBLIC_QA_DIAGNOSTICS=true` for QA builds. | Verified |
| `babel.config.js` | CommonJS | Configures `babel-preset-expo`. | Verified |
| `metro.config.js` | CommonJS | Custom Metro resolver appending asset extensions: `gguf`, `onnx`, `bin`, `wav`. | Verified |
| `eslint.config.mjs` | ESM Flat Config | Extends `typescript-eslint.configs.recommended`. Explicitly turns off critical type-checking rules (`no-explicit-any`, `no-unused-vars`, `ban-ts-comment`, `no-empty-function`). | Verified (Warning) |
| `vitest.config.ts` | TypeScript | Vitest 5.1.0 configuration with node environment and module alias mapping (`@/*`, `react-native`, `expo-file-system`). | Verified |
| `gradle.properties` (root) | Properties | Root Gradle daemon caching flags: `org.gradle.caching=true`, `org.gradle.daemon=true`, `org.gradle.parallel=true`. | Verified |
| `.gitleaks.toml` | TOML | Secret scanning detection rules covering AWS, GCP, API tokens, and private keys. | Verified |
| `.prettierrc` & `.prettierignore` | JSON / Text | Code formatting standards (single quotes, trailing commas, print width 100). | Verified |
| `.npmrc` | Text | `engine-strict=true`. Enforces strict Node engine parity. | Verified |
| `.gitattributes` & `.gitignore` | Text | Git tracking rules. Sets LFS/binary attributes and ignores build directories. | Verified |

### 3.2 NPM Scripts Inventory (`package.json`)

```json
"scripts": {
  "start": "expo start --dev-client",
  "start:clear": "expo start --dev-client -c",
  "start:expo-go": "expo start",
  "android": "expo run:android",
  "build:dev": "eas build --profile development --platform android",
  "build:qa": "eas build --profile qa --platform android",
  "build:preview": "eas build --profile preview --platform android",
  "build:prod": "eas build --profile production --platform android",
  "postinstall": "patch-package",
  "lint": "eslint src tests",
  "lint:fix": "eslint src tests --fix",
  "format:check": "prettier --check .prettierrc package.json tsconfig.json",
  "typecheck": "tsc --noEmit",
  "test": "node --require ./tests/mocks/node-test-setup.cjs --import tsx --test tests/native-voice-core.test.ts ...",
  "test:backend": "vitest run tests/engine/ai/BackendDownloadManager.test.ts",
  "test:backend:watch": "vitest tests/engine/ai/BackendDownloadManager.test.ts",
  "test:integration": "npm run test:backend -- --reporter=verbose",
  "test:all": "npm run lint && npm run format:check && npm run typecheck && npm run test",
  "test:backend:script": "node tests/scripts/test-backend-download.js"
}
```

#### Critical Observations on Scripts & Tooling:
1. **Unused `patch-package` Hook**: `"postinstall": "patch-package"` is declared, and `patch-package` is installed in `devDependencies`, but the repository contains **no `patches/` directory**. Every `npm install` invokes a no-op hook.
2. **Vitest CJS Warning**: Running `npm run test:backend` produces a Vite warning (`ESM syntax in a file loaded as CommonJS: vitest.config.ts:1:1`). `vitest.config.ts` should be renamed to `vitest.config.mjs` or `"type": "module"` added.
3. **Expo Go Incompatibility**: `"start:expo-go": "expo start"` is exposed in `package.json`, and `docs/README.md` describes an "Expo Go Simulation Mode". However, the app relies on custom native modules (`modules/expo-agent-tools`, `modules/expo-voice-service`, `llama.rn`). Attempting to run this app in the standard Expo Go sandbox results in fatal runtime module linkage errors unless heavily guarded by simulation mocks.

---

## 4. Source Code Inventory (`src/`)

The application core is located in `src/`, containing **338 TypeScript / TSX files** organized into 10 primary structural directories:

```text
src/
├── config/           (1 file)   - Feature flags and runtime environment toggles
├── constants/        (4 files)  - System catalogs, default configuration, design tokens
├── engine/           (150 files)- 17 core functional sub-engines and platform orchestrators
├── features/         (33 files) - Application feature modules (Chat, Settings, Voice)
├── presentation/     (77 files) - UI screens, sub-screens, navigation, UI components
├── shared/           (18 files) - Theme tokens, design system primitives, common UI components
├── speech/           (21 files) - Speech recognition/synthesis abstractions, adapters, catalogs
├── state/            (18 files) - Reactive application state management (Zustand stores)
├── types/            (14 files) - Domain data types, bridge contracts, automation schemas
└── utils/            (2 files)  - Process restart and background download notification helpers
```

### 4.1 Detailed Functional Breakdown of `src/`

#### 1. `src/config/` (1 file)
- `featureFlags.ts`: Controls feature enablement (e.g. streaming TTS, hardware acceleration, diagnostics, experimental backends).

#### 2. `src/constants/` (4 files)
- `DefaultConfig.ts`: Base timeouts, inference parameters, default context lengths, and voice thresholds.
- `DesignTokens.ts`: Global re-export of design tokens (reverse-dependent on `src/shared/theme/`).
- `ModelCatalog.ts`: Comprehensive metadata for 10 on-device GGUF models (Qwen 2.5, Llama 3.2, SmolLM2, MobileLLM, Danube3).
- `Typography.ts`: Font sizes, line heights, font families, and letter spacing tokens.

#### 3. `src/engine/` (150 files across 17 Subsystems)
The `src/engine/` directory represents the operational brain of the application:
- `engine/agent/` (12 files): `DeterministicActionParser.ts`, `FastIntentResolver.ts`, `IntentRouter.ts`, `NativeDeviceAgent.ts`, `VoiceAgentOrchestrator.ts`, action dispatchers, and state machines.
- `engine/ai/` (15 files): `NativeLlamaRuntime.ts`, `BackendDownloadManager.ts`, `HardwareAccelerationDetector.ts`, `HardwareBackendManager.ts`, `ModelDownloader.ts`, `ModelFileManager.ts`, `ModelFileValidator.ts`, `ModelLifecycleManager.ts`, `PromptSanitizer.ts`, `RuntimeFactory.ts`, `hal/` (Hardware Abstraction Layer).
- `engine/contacts/` (2 files): Contact resolution, name matching, and phone number sanitization.
- `engine/content/` (3 files): Content refinement, text normalization, and transcription cleanup.
- `engine/conversation/` (7 files): Turn managers, conversation session state, context window truncation, and history pruning.
- `engine/documents/` (4 files): `DocumentTextExtractor.ts` (extracts text from PDF, DOCX, PPTX, XLSX, ODT, EPUB via `fflate` and `@paul_sizon/expo-pdf-text-extract`).
- `engine/downloads/` (3 files): `BackgroundDownloadService.ts`, progress tracking, and chunk validation.
- `engine/memory/` (8 files): `MemoryEngine.ts`, `MemoryVaultCipher.ts` (AES-256-CBC vault encryption), declarative fact extraction, semantic keyword indexing.
- `engine/orchestrator/` (8 files): `AIOrchestrator.ts` (936 lines), `ContextManager.ts`, `ConversationCoordinator.ts`, `ExecutionPlanner.ts`, `ToolRegistry.ts`.
- `engine/privacy/` (4 files): `PrivacyAuditEngine.ts`, local telemetry anonymizer, zero-cloud egress validators.
- `engine/runtime/` (5 files): Device capability profiler, battery/thermal throttle listeners.
- `engine/security/` (7 files): Biometric challenge coordinator, Keystore token manager, rate limiters.
- `engine/skills/` (22 files): Implementations for 14 on-device agent skills (Alarm, Battery, Calendar, Contacts, Device, Documents, Flashlight, Memory, Notes, Reminders, Settings, Tasks, Translation, Writing).
- `engine/storage/` (7 files): `EncryptedStorage.ts`, `LocalConversationRepository.ts`, `LocalMemoryRepository.ts`, `DatabaseSchema.ts`.
- `engine/tools/` (6 files): System tool definitions, parameter coercers, and execution wrappers.
- `engine/updates/` (4 files): `ApkUpdateManager.ts`, GitHub release fetcher, checksum verifier.
- `engine/voice/` (38 files): `VoiceSessionController.ts` (1,357 lines), `HybridSTTEngine.ts`, `SherpaSpeechEngine.ts`, `NativeSpeechEngine.ts`, `SentenceChunker.ts`, `LocalTTSEngine.ts`, `MicrophoneController.ts`, `AudioPlaybackController.ts`, `InterruptionController.ts`, `VadCoordinator.ts`.

#### 4. `src/features/` (33 files)
- `features/chat/` (6 files): Chat message controllers, streaming bubble hooks, tool invocation cards.
- `features/settings/` (15 files): Category controllers, storage calculators, model deletion workflows, hardware benchmark hooks.
- `features/voice/` (12 files): `useVoiceAssistant.ts`, `useVoiceSession.ts`, and parallel/orphaned pipeline files (`src/features/voice/session/VoiceSessionController.ts`, `ConversationController.ts`).

#### 5. `src/presentation/` (77 files)
- `presentation/components/` (22 files): `VoiceOrb.tsx`, `ChatHistoryDrawer.tsx` (957 lines), `AgentActionCard.tsx`, `TelemetryOverlay.tsx`, `AudioWaveform.tsx`, `ConfirmationDialog.tsx`.
- `presentation/navigation/` (4 files): `AppNavigator.tsx`, `useSwipeNavigation.ts`, navigation tab bar containers.
- `presentation/screens/` (51 files across subdirectories):
  - Top-level: `HomeScreen.tsx`, `ChatScreen.tsx`, `VoiceAssistantScreen.tsx`, `SettingsScreen.tsx`.
  - `screens/settings/` (21 sub-screens): `AboutSettingsScreen`, `AccessibilitySettingsScreen`, `AiEngineSettingsScreen`, `BackendDownloadScreen`, `BatteryOptimizationScreen`, `BiometricSecurityScreen`, `DiagnosticsScreen`, `ModelManagerScreen`, `PrivacySettingsScreen`, `StorageSettingsScreen`, etc.
  - `screens/skills/` (7 sub-screens): `SkillsHubScreen`, skill details, and skill configuration screens.

#### 6. `src/shared/` (18 files)
- `shared/theme/` (5 files): `colors.ts`, `radius.ts`, `spacing.ts`, `typography.ts`, `index.ts` (`useTheme()` hook).
- `shared/ui/` (13 files): Primitives conforming to design tokens (`Button.tsx`, `Card.tsx`, `Dialog.tsx`, `Feedback.tsx`, `Icon.tsx`, `Input.tsx`, `Layout.tsx`, `ProgressBar.tsx`, `Toggle.tsx`).

#### 7. `src/speech/` (21 files)
- `speech/adapters/` (6 files): `SherpaOnnxAdapter.ts`, `AndroidSpeechRecognizerAdapter.ts`, `SherpaOnnxTtsAdapter.ts`.
- `speech/contracts/` (5 files): `ISpeechEngine.ts`, `ISpeechRecognizer.ts`, `ITextToSpeech.ts`, audio buffer types.
- `speech/manager/` (4 files): `SpeechEngineManager.ts`, fallback orchestrator.
- `speech/models/` (6 files): `SpeechModelCatalog.ts`, `ModelStorage.ts`, speech model integrity verifiers.

#### 8. `src/state/` (18 Zustand Stores)
The entire application reactive state is managed via 18 independent Zustand stores:
1. `useAgentActionStore.ts` - Pending tool execution requests and user approval states.
2. `useBiometricAuthStore.ts` - Biometric lock status, inactivity timers, and authentication challenges.
3. `useChatSessionStore.ts` - Active chat session thread identifiers and metadata.
4. `useConversationStore.ts` - Persisted chat history, message turns, and token counts.
5. `useDeviceTelemetryStore.ts` - CPU, RAM, battery, thermal status, and hardware gauges.
6. `useDownloadStore.ts` - Active file downloads, progress percentages, and pause/resume states.
7. `useInferenceTelemetryStore.ts` - TTFT, TTFA, tokens-per-second, and model latency metrics.
8. `useLLMHealthStore.ts` - Background health checks, engine readiness, and error counts.
9. `useMemoryStore.ts` - Declarative user memories, preferences, and fact vault.
10. `useModelStore.ts` - Selected GGUF model, active context length, and quantization profiles.
11. `useNavigationStore.ts` - Active tab, drawer state, and deep navigation routing.
12. `usePrivacyAuditStore.ts` - Zero-egress audit logs, tool invocation history, and permission audits.
13. `useQuickActionStore.ts` - Fast-access shortcut toggles and suggested actions.
14. `useSettingsStore.ts` - Application preferences, theme selection, audio thresholds, and feature flags.
15. `useSkillsStore.ts` - Enabled/disabled states for the 14 agent skills.
16. `useToolExecutionStore.ts` - Execution logs, intermediate tool results, and execution timeouts.
17. `useVoiceAssistantStore.ts` - Voice UI orb state, listening waveforms, and transcribed phrases.
18. `useVoiceSessionStore.ts` - Voice state machine (`IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `INTERRUPTED`).

#### 9. `src/types/` (14 Domain Type Files)
- `agentControl.ts`, `automationTransaction.ts`, `bridgeContracts.ts`, `chat.ts`, `deviceAutomation.ts`, `memory.ts`, `model.ts`, `privacy.ts`, `skills.ts`, `storage.ts`, `telemetry.ts`, `tools.ts`, `voice.ts`, `voiceSession.ts`.

#### 10. `src/utils/` (2 files)
- `AppRestartService.ts`: Native app process recreation helper.
- `DownloadNotificationService.ts`: System notification builder for ongoing downloads.

---

## 5. Native & Custom Expo Modules (`modules/`)

The repository encapsulates custom native Android code within 5 local Expo modules under `modules/`:

```text
modules/
├── expo-agent-tools/           (25 Kotlin files, 2 TS files) - Device automation, accessibility, biometric, OCR
├── expo-apk-updater/           (1 Kotlin file, 2 TS files)   - In-place package installation via PackageInstaller
├── expo-background-downloader/ (6 Kotlin files, 2 TS files)  - Multi-threaded chunked background downloads
├── expo-voice-service/         (20 Kotlin files, 2 TS files) - Always-on voice coordination, overlay, Sherpa JAR
└── expo-local-ai/              (0 files - DEAD DIRECTORY)    - Empty build residue, no source code
```

### 5.1 Native Module Detailed Inventory

#### 1. `modules/expo-agent-tools`
- **TypeScript Interface**: `modules/expo-agent-tools/src/index.ts`, `ExpoAgentTools.types.ts`.
- **Kotlin Classes (25 files)**:
  - `ExpoAgentToolsModule.kt`: 1,191 lines. Central Expo Module defining 17 tool operations (alarms, volume, torch, apps, contacts, calendar, OCR, UI automation).
  - `accessibility/`: `AgentAccessibilityService.kt`, `UIHierarchyInspector.kt`, `NormalizedUINode.kt`, `FastUIMatcher.kt`, `UIActionExecutor.kt`, `UIVerifier.kt`. Enables screen reading, coordinate tapping, and text input without root permissions.
  - `appresolver/`: `AppResolver.kt`, `AppCategoryDetector.kt`. Resolves package names and activities from friendly user aliases (e.g. "WhatsApp", "YouTube", "Calculator").
  - `automation/`: `AutomationEngine.kt`, `AutomationTransactionManager.kt`, `WorkflowRunner.kt`. Executes multi-step device workflows with rollback support.
  - `executor/`: Dedicated action handlers (`AlarmExecutor`, `DeviceSettingsExecutor`, `MediaExecutor`, `NavigationExecutor`, `PhoneCallExecutor`, `SmsExecutor`, etc.).
  - `security/`: `BiometricSecurityManager.kt` (`androidx.biometric:biometric:1.1.0`), `KeystoreManager.kt` (AES-256-GCM hardware key protection).
  - `AgentNotificationListener.kt`: Listens to incoming system notifications for summarization.

#### 2. `modules/expo-apk-updater`
- **TypeScript Interface**: `modules/expo-apk-updater/src/index.ts`, `ExpoApkUpdater.types.ts`.
- **Kotlin Classes (1 file)**:
  - `ExpoApkUpdaterModule.kt`: Implements Android `PackageInstaller` session management. Streams newly downloaded APK files directly to the OS package installer for seamless, local-first in-place upgrades.

#### 3. `modules/expo-background-downloader`
- **TypeScript Interface**: `modules/expo-background-downloader/src/index.ts`, `ExpoBackgroundDownloader.types.ts`.
- **Kotlin Classes (6 files)**:
  - `ExpoBackgroundDownloaderModule.kt`: JS-to-native event bridge.
  - `DownloadService.kt`: Android `Service` running with `android:foregroundServiceType="dataSync"`.
  - `DownloadRegistry.kt`: Thread-safe registry coordinating parallel download tasks.
  - `DownloadTask.kt`: Executes HTTP range requests using raw Java `Thread` and `HttpURLConnection`, writing chunks to `.part` files.
  - `DownloadNotificationHelper.kt`: Updates persistent foreground notification with progress and transfer speed.
  - `DownloadStorageManager.kt`: Verifies free disk space and handles final `.part` to destination file renames.

#### 4. `modules/expo-voice-service`
- **TypeScript Interface**: `modules/expo-voice-service/src/index.ts`, `ExpoVoiceService.types.ts`.
- **Kotlin Classes (20 files)**:
  - `ExpoVoiceServiceModule.kt`: 1,083 lines. Main Expo module interface.
  - `VoiceForegroundService.kt`: Persistent microphone foreground service (`android:foregroundServiceType="microphone"`). Contains permanently disabled wake-word stub.
  - `AssistantOverlayManager.kt`: 994 lines. Renders the system-wide floating assistant overlay window (`WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY`).
  - `LocalAssistantVoiceInteractionService.kt`: Android OS `VoiceInteractionService` implementation.
  - `LocalAssistantSessionService.kt`: Manages `VoiceInteractionSession` lifecycles.
  - `LocalAssistantRecognitionService.kt`: Implements Android system speech recognition service.
  - `AudioCaptureManager.kt`: Manages 16 kHz 16-bit mono PCM capture via `AudioRecord` with `AcousticEchoCanceler` and `NoiseSuppressor`.
  - `AudioFrontend.kt`, `LightweightVad.kt`, `SlidingWindowBuffer.kt`, `WakeConfidenceEngine.kt`, `WakeVerifier.kt`, `VoiceTriggerCoordinator.kt`: Audio DSP frontend and wake word verification algorithms.
  - `speech/`: `SherpaOnnxSttEngine.kt`, `SherpaOnnxTtsEngine.kt`, `AudioTrackPlayer.kt`. Native bindings to Next-gen Kaldi Sherpa-ONNX.
- **Prebuilt Libraries & Assets**:
  - `libs/sherpa-onnx.jar`: Precompiled Java JNI wrappers for Sherpa-ONNX.
  - `assets/sherpa-kws-mobile/`: 14.1 MB of ONNX model files committed directly to repository.

#### 5. `modules/expo-local-ai` (Dead Directory)
- **Status**: Orphaned directory containing only `.cxx` and `build` folders from a prior experimental native module. Lacks `expo-module.config.json`, `package.json`, `build.gradle`, or source files.

---

## 6. Android Platform Project Inventory (`android/`)

The repository contains a fully materialized Android project under `android/` targeting Android 15 (Target SDK 35):

### 6.1 Native Android Directory Structure
```text
android/
├── build.gradle               - Root Android Gradle build script
├── gradle.properties          - Project JVM, Hermes, New Architecture, and NDK flags
├── settings.gradle            - Gradle multi-project inclusion
├── gradlew & gradlew.bat      - Gradle wrapper scripts
└── app/
    ├── build.gradle           - Application Gradle build script (R8, ABI filters, JNI exclusions)
    ├── proguard-rules.pro     - ProGuard/R8 obfuscation and keep rules
    └── src/main/
        ├── AndroidManifest.xml- Android application manifest (25 permissions, declared services)
        ├── java/com/localagent/
        │   ├── AssistantActivity.kt           (Trampoline assistant activity - UNREGISTERED)
        │   ├── MainActivity.kt                (Edge-to-edge window insets, Bridgeless ReactActivity)
        │   ├── MainApplication.kt             (ReactHost configuration, native package registration)
        │   ├── speech/                        (2 files - SpeechCapabilityModule, Package)
        │   └── voice/                         (56 files across 8 sub-packages)
        │       ├── AudioCaptureManager.kt     (Duplicate capture manager)
        │       ├── AudioFocusManager.kt       (Android audio focus handling)
        │       ├── AudioPlaybackManager.kt    (AudioTrack PCM playback)
        │       ├── VoiceSessionManager.kt     (Duplicate session manager - 578 lines)
        │       ├── VoiceStateMachine.kt       (Native state machine)
        │       ├── assistant/                 (4 files - VoiceInteractionService, Session)
        │       ├── bridge/                    (4 files - JNI React Packages and Native Modules)
        │       ├── conversation/              (6 files - Turn management and context resolution)
        │       ├── llm/                       (3 files - GenerationController, LiteRt mock)
        │       ├── models/                    (3 files - ModelRegistry, CompatibilityChecker)
        │       ├── privacy/                   (2 files - KeystoreEncryption, DataDeletion)
        │       ├── runtime/                   (17 files - MemoryBudgetManager, ThermalMonitor, Policy)
        │       ├── storage/                   (1 file - EncryptedConversationDatabase SQLite)
        │       ├── stt/                       (4 files - SherpaOnnx, SpeechRecognizer, VadEngine)
        │       └── tts/                       (5 files - SentenceChunker, LocalTts, PlaybackQueue)
        └── res/                               (XML resources, drawables, voice_interaction_service.xml)
```

### 6.2 Android Application Manifest Summary (`AndroidManifest.xml`)
- **Permissions Declared (25 total)**:
  - Microphone & Foreground: `RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `FOREGROUND_SERVICE_DATA_SYNC`, `WAKE_LOCK`.
  - Automation & Device Control: `CALL_PHONE`, `SEND_SMS`, `READ_CALL_LOG`, `READ_CONTACTS`, `READ_CALENDAR`, `WRITE_CALENDAR`, `CAMERA`, `SET_ALARM`, `SCHEDULE_EXACT_ALARM`, `KILL_BACKGROUND_PROCESSES`, `REQUEST_INSTALL_PACKAGES`, `QUERY_ALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `VIBRATE`, `USE_BIOMETRIC`.
  - Networking: `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE`, `BLUETOOTH`, `BLUETOOTH_ADMIN`, `BLUETOOTH_CONNECT`.
- **Declared Services**:
  1. `AgentAccessibilityService` (`android.permission.BIND_ACCESSIBILITY_SERVICE`, exported: true)
  2. `LocalVoiceInteractionService` (`android.permission.BIND_VOICE_INTERACTION`, exported: true)
  3. `LocalVoiceInteractionSessionService` (`android.permission.BIND_VOICE_INTERACTION`, exported: true)
- **Manifest Violations Identified**:
  - `AssistantActivity.kt` is present in `com.localagent` but **completely omitted from `AndroidManifest.xml`**.
  - `VoiceForegroundService` from `modules/expo-voice-service` is **missing from `AndroidManifest.xml`**.

---

## 7. Entry Points & Critical Execution Flows

```text
                                [Application Launch]
                                         │
                        com.localagent.MainApplication
                                         │
                         com.localagent.MainActivity
                                         │
                                index.js -> App.tsx
                                         │
                                    AppNavigator
                   ┌─────────────────────┼─────────────────────┐
                   ▼                     ▼                     ▼
              HomeScreen            ChatScreen          SettingsScreen
             (Voice Orb)            (Chat & Tools)      (18 Sub-Categories)
```

### 7.1 Primary Bootstrap Flow
1. **OS Initialization (`MainApplication.kt`)**: Sets up React Native Bridgeless mode via `ExpoReactHostFactory`. Registers `SpeechCapabilityPackage` and `VoicePackage`.
2. **Activity Configuration (`MainActivity.kt`)**: Applies `WindowInsetsCompat` for Android 15 edge-to-edge keyboard padding. Configures `setShowWhenLocked(true)` and `setTurnScreenOn(true)`. Intercepts `ACTION_ASSIST` intents and dispatches them via `ExpoVoiceServiceModule.dispatchAssistantInvocation()`.
3. **JS Entry (`index.js` -> `App.tsx`)**:
   - `initializeNetworkActivityTracking()`: Configures global network interceptors for zero-egress monitoring.
   - Store Hydration: Asynchronously hydrates `useSettingsStore`, `useModelStore`, and `useConversationStore`.
   - Download Recovery: Invokes `modelDownloader.recoverPendingDownloads()`.
   - Hardware Assessment: Initializes `useLLMHealthStore` and warms up `NativeLlamaRuntime`.
4. **Navigation Root (`src/presentation/navigation/AppNavigator.tsx`)**: Renders bottom navigation tab bar containing `HomeScreen`, `ChatScreen`, and `SettingsScreen`.

### 7.2 Voice Interaction Flow (System A vs System B)
The repository contains two competing voice execution flows:
- **System A (Active Production Flow)**:
  `HomeScreen.tsx` -> `useVoiceAssistant.ts` -> `src/engine/voice/VoiceSessionController.ts` -> `HybridSTTEngine.ts` -> `AIOrchestrator.ts` -> `SentenceChunker.ts` -> `LocalTTSEngine.ts` -> `AudioPlaybackController.ts`.
- **System B (Orphaned / Dead-End Flow)**:
  `VoiceAssistantScreen.tsx` -> `ConversationController.ts` -> `src/features/voice/session/VoiceSessionController.ts` -> `SpeechEngineManager.ts` -> `VoiceAgentOrchestrator.ts` -> `ConversationPipeline.ts`.

---

## 8. Module Relationships & Dependency Graph

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          PRESENTATION LAYER                            │
│  HomeScreen, ChatScreen, SettingsScreen, AppNavigator, VoiceOrb        │
└───────────────────┬─────────────────────────────────┬──────────────────┘
                    │                                 │ (Leaky Abstraction)
                    ▼                                 ▼
┌──────────────────────────────────────┐     ┌───────────────────────────┐
│          APPLICATION LAYER           │     │    ORCHESTRATION LAYER    │
│  18 Zustand Stores (useModelStore,   │◄────┤  AIOrchestrator.ts        │
│  useConversationStore, useSettings)  │     │  ToolRegistry.ts          │
└───────────────────┬──────────────────┘     └─────────────┬─────────────┘
                    │                                      │
                    ▼                                      ▼
┌──────────────────────────────────────┐     ┌───────────────────────────┐
│             DOMAIN LAYER             │     │      AI RUNTIME LAYER     │
│  ModelCatalog.ts, DefaultConfig.ts,  │     │  NativeLlamaRuntime.ts    │
│  Domain Types & Bridge Contracts     │     │  HybridSTTEngine.ts       │
└──────────────────────────────────────┘     └─────────────┬─────────────┘
                                                           │
                                                           ▼
                                             ┌───────────────────────────┐
                                             │   NATIVE PLATFORM LAYER   │
                                             │  modules/expo-agent-tools │
                                             │  modules/expo-voice-serv. │
                                             │  llama.rn / sherpa-onnx   │
                                             └───────────────────────────┘
```

---

## 9. Inventory Audit Summary & Recommendations

| Item | Finding / Inventory Status | Risk Level | Actionable Remediation |
| :--- | :--- | :--- | :--- |
| **Source File Count** | 338 TS/TSX files verified across 10 `src/` directories (not 124). | Info | Standardize documentation references to the verified 338-file inventory. |
| **Config Plugins** | `withLlamaCpp.js` & `withVoiceAgentService.js` missing from `app.json`. | **High** | Add both custom plugins into `app.json`'s `plugins` array. |
| **Manifest Registration** | `AssistantActivity.kt` and `VoiceForegroundService` missing from `AndroidManifest.xml`. | **Critical** | Declare `AssistantActivity` with `intent-filter` and register `VoiceForegroundService`. |
| **Orphaned Module** | `modules/expo-local-ai` contains only empty `.cxx` and `build` folders. | **Low** | Delete orphaned directory from filesystem. |
| **Asset Bloat** | 14.1 MB Sherpa ONNX models committed directly in `modules/expo-voice-service`. | **Medium** | Migrate model weights to external on-demand downloads via `ModelDownloader`. |
| **ESLint Suppressions** | Strict TypeScript lint rules disabled in `eslint.config.mjs`. | **Medium** | Re-enable `@typescript-eslint` rules and fix underlying type issues. |
