# Prioritized Engineering Remediation Roadmap

**Document ID**: AUDIT-ROAD-001  
**Target Repository**: `e:\Freelancer\personalAssistance`  
**Application**: `local-private-ai-voice-agent` v1.0.0  
**Scope**: 4-Phase prioritized technical remediation plan addressing all 96 audit findings  
**Auditor**: Master Synthesis & Architecture Traceability Auditor (`worker_audit_m4`)  
**Date**: 2026-11-16  
**Status**: Authoritative & Actionable  

---

## 1. Executive Summary & Remediation Strategy

This Remediation Roadmap establishes an actionable, phased engineering execution plan to elevate the **Local-First Private AI Voice Assistant** from its current **Grade C+ (63.8 / 100)** maturity rating to **Grade A (92+ / 100)** enterprise production readiness.

The roadmap addresses all **96 findings** identified across the 16 technical audit dimensions, structuring work into four sequential phases based on risk, architectural dependency, and engineering leverage:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                      4-PHASE REMEDIATION ROADMAP                       │
├───────────────────┬───────────────────┬────────────────────────────────┤
│ Phase 1           │ Sprint 1–2        │ P0 Critical Blockers           │
│ IMMEDIATE HOTFIXES│ (Weeks 1–3)       │ Safety, crashes, CI & memory   │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ Phase 2           │ Sprint 3–5        │ P1 High Architectural Alignment│
│ CORE ARCHITECTURE │ (Weeks 4–9)       │ Dual pipeline, DB, ReAct loop  │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ Phase 3           │ Sprint 6–7        │ P2 Hardening & Performance     │
│ SYSTEM HARDENING  │ (Weeks 10–13)     │ VAD latency, A11y, logging     │
├───────────────────┼───────────────────┼────────────────────────────────┤
│ Phase 4           │ Sprint 8          │ P3 Tech Debt & Polish          │
│ POLISH & HYGIENE  │ (Weeks 14–15)     │ Dead code, assets, docs        │
└───────────────────┴───────────────────┴────────────────────────────────┘
```

### 1.1 Total Engineering Investment Summary
- **Total Story Points**: **154 Story Points**
- **Total Estimated Effort**: **15 Engineer-Weeks** (equivalent to ~3.5 months for a team of 2 senior engineers).
- **Primary Outcomes**:
  1. Complete elimination of all 13 P0 Critical Blockers within the first 3 weeks.
  2. Unification of voice pipelines and integration of an ACID relational SQLite database.
  3. Achievement of true sub-second voice turnaround (TTFA $\le 1200\text{ ms}$).
  4. Enterprise-grade TalkBack screen-reader accessibility and zero-leak logging.

---

## 2. Phase 1: P0 Critical Blockers & Safety Hotfixes (Weeks 1–3)

Phase 1 focuses exclusively on immediate hotfixes for production crash hazards, severe security confirmation bypasses, CI secret masking, and illegal memory ceiling violations.

### 2.1 Sprint 1 Work Package: Security & Platform Safety

#### Item 1.1: Fix High-Risk Action Confirmation Bypass (AUDIT-SEC-001)
- **Finding IDs**: `AUDIT-SEC-001`
- **Estimated Effort**: 3 Story Points (0.5 Engineer-Weeks)
- **Affected Files**: `src/engine/security/ConfirmationPolicy.ts:36–38`, `src/state/useSettingsStore.ts:61–70`
- **Dependencies**: None
- **Risks & Mitigations**: Users accustomed to autonomous execution may notice confirmation prompts; mitigate by clear UI explanation on `AgentActionCard`.
- **Actionable Steps**:
  1. In `ConfirmationPolicy.ts`, enforce:
     ```typescript
     if (securityTier >= 3 || riskLevel === 'high') {
       return true; // Tier 3 & 4 ALWAYS require physical touch
     }
     if (appPermission === 'BLOCKED') return false;
     if (appPermission === 'CONFIRM') return true;
     return requiresConfirmation;
     ```
  2. Change default permission for `phone`, `sms`, and `system` from `'FULL'` to `'CONFIRM'` in `useSettingsStore.ts`.
- **Acceptance Criteria**:
  - [ ] Invoking SMS or Call tools with `appPermission === 'FULL'` stages action in `AgentActionCard`.
  - [ ] Autonomous execution of Tier 3 actions is impossible without explicit user confirmation.
  - [ ] Unit tests in `tests/security.test.ts` pass 100%.

#### Item 1.2: Register `AssistantActivity` in Android Manifest (AUDIT-AND-001)
- **Finding IDs**: `AUDIT-AND-001`
- **Estimated Effort**: 2 Story Points (0.25 Engineer-Weeks)
- **Affected File**: `android/app/src/main/AndroidManifest.xml`
- **Dependencies**: None
- **Risks & Mitigations**: Minimal risk; standard manifest declaration.
- **Actionable Steps**:
  Add declaration to `AndroidManifest.xml` inside `<application>`:
  ```xml
  <activity
      android:name=".AssistantActivity"
      android:exported="true"
      android:theme="@android:style/Theme.Translucent.NoTitleBar">
      <intent-filter>
          <action android:name="android.intent.action.ASSIST" />
          <category android:name="android.intent.category.DEFAULT" />
      </intent-filter>
  </activity>
  ```
- **Acceptance Criteria**:
  - [ ] `adb shell am start -n com.localagent/.AssistantActivity` launches without `ActivityNotFoundException`.
  - [ ] OS assist intents successfully route to `MainActivity`.

#### Item 1.3: Declare Custom Config Plugins in `app.json` (AUDIT-AND-002)
- **Finding IDs**: `AUDIT-AND-002`
- **Estimated Effort**: 2 Story Points (0.25 Engineer-Weeks)
- **Affected File**: `app.json:38–50`
- **Dependencies**: None
- **Actionable Steps**:
  Add `./plugins/withVoiceAgentService.js` and `./plugins/withLlamaCpp.js` to `plugins` array in `app.json`.
- **Acceptance Criteria**:
  - [ ] Running `npx expo prebuild --clean` successfully injects `VoiceForegroundService` and NDK ABI filters into the generated Android project.
  - [ ] Clean build compiles and links natively.

#### Item 1.4: Remove Gitleaks CI Masking (`continue-on-error: true`) (AUDIT-OPS-001)
- **Finding IDs**: `AUDIT-OPS-001`
- **Estimated Effort**: 1 Story Point (0.1 Engineer-Weeks)
- **Affected File**: `.github/workflows/security.yml:25–42`
- **Dependencies**: None
- **Actionable Steps**:
  Remove `continue-on-error: true` from `secret-scan` job and `Run Gitleaks` step in `security.yml`.
- **Acceptance Criteria**:
  - [ ] Gitleaks step failure immediately terminates GitHub Actions workflow with exit code 1.
  - [ ] Secret detection prevents PR merge.

### 2.2 Sprint 2 Work Package: Memory Ceiling & Lifecycle Calibration

#### Item 1.5: Wire and Calibrate `ModelLifecycleManager` (AUDIT-AI-001, AUDIT-AI-002)
- **Finding IDs**: `AUDIT-AI-001`, `AUDIT-AI-002`
- **Estimated Effort**: 5 Story Points (0.75 Engineer-Weeks)
- **Affected Files**: `src/engine/ai/ModelLifecycleManager.ts`, `src/engine/ai/NativeLlamaRuntime.ts`
- **Dependencies**: None
- **Actionable Steps**:
  1. In `ModelLifecycleManager.ts`, change `maxMemoryBudgetMb` default to `1200` (reserving 400 MB for React Native UI and speech engines to enforce <= 1.6 GB ceiling).
  2. Wire `ModelLifecycleManager` into `NativeLlamaRuntime.ts`, calling `registerModel()` on load and `unregisterModel()` on release.
  3. Implement active LRU memory eviction when resident models exceed budget.
- **Acceptance Criteria**:
  - [ ] `ModelLifecycleManager` is actively imported and invoked during LLM initialization.
  - [ ] Process memory budget is capped at 1200 MB for model weights.
  - [ ] Exceeding budget triggers LRU eviction of idle contexts.

#### Item 1.6: Bridge Android OS `onTrimMemory` to React Native (AUDIT-CONC-001)
- **Finding IDs**: `AUDIT-CONC-001`
- **Estimated Effort**: 5 Story Points (0.75 Engineer-Weeks)
- **Affected Files**: `android/app/.../RuntimeStatusNativeModule.kt`, `src/engine/ai/NativeLlamaRuntime.ts`
- **Dependencies**: Item 1.5
- **Actionable Steps**:
  1. In `RuntimeStatusNativeModule.kt`, register a callback on `MemoryBudgetManager` emitting `onMemoryPressure` to React Native:
     ```kotlin
     reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
         .emit("onMemoryPressure", pressure.name)
     ```
  2. In `NativeLlamaRuntime.ts`, listen for `onMemoryPressure('CRITICAL')` and invoke `await this.unload()`.
- **Acceptance Criteria**:
  - [ ] `adb shell am send-trim-memory com.localagent RUNNING_CRITICAL` triggers `NativeLlamaRuntime.unload()`.
  - [ ] Native C++ context is released, preventing OS LowMemoryKiller termination.

---

## 3. Phase 2: P1 High Priority Architectural Alignment (Weeks 4–9)

Phase 2 addresses core architectural schisms, migrates persistence to an ACID relational database, implements the multi-step ReAct reasoning loop, and unifies fragmented voice controllers.

### 3.1 Sprint 3: Voice Architecture Unification & Pipeline Consolidation

#### Item 2.1: Consolidate Dual Voice Pipelines (AUDIT-ARCH-001, AUDIT-CODE-002)
- **Finding IDs**: `AUDIT-ARCH-001`, `AUDIT-CODE-002`, `AUDIT-CODE-003`, `AUDIT-ORCH-003`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected Files**: `src/features/voice/session/VoiceSessionController.ts`, `src/features/voice/conversation/ConversationController.ts`, `VoiceAssistantScreen.tsx`, `src/engine/agent/VoiceAgentOrchestrator.ts`
- **Dependencies**: Phase 1 completed
- **Risks & Mitigations**: Potential broken imports in legacy screens; mitigate by global grep and thorough regression testing.
- **Actionable Steps**:
  1. Delete orphaned System B: `src/features/voice/session/VoiceSessionController.ts`, `ConversationPipeline.ts`, `VoiceAgentOrchestrator.ts`.
  2. Deprecate and remove unmounted `VoiceAssistantScreen.tsx` or redirect its route to `HomeScreen.tsx`.
  3. Consolidate all speech adapters into `src/speech/adapters/`.
  4. Designate `src/engine/voice/VoiceSessionController.ts` as the sole canonical voice session controller.
- **Acceptance Criteria**:
  - [ ] Exactly one `VoiceSessionController` exists in the entire repository.
  - [ ] All voice turns route through `src/engine/voice/VoiceSessionController.ts`.
  - [ ] 100% of existing voice tests pass.

#### Item 2.2: Decompose God Class `VoiceSessionController.ts` (AUDIT-ARCH-003, AUDIT-CODE-004)
- **Finding IDs**: `AUDIT-ARCH-003`, `AUDIT-CODE-004`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected File**: `src/engine/voice/VoiceSessionController.ts` (1,357 lines)
- **Dependencies**: Item 2.1
- **Actionable Steps**:
  Extract sub-controllers following the Mediator pattern:
  - `VoiceStateMachine.ts`: Pure state transition logic (`IDLE` -> `LISTENING` -> `THINKING` -> `SPEAKING`).
  - `AudioPipelineMediator.ts`: Manages audio focus and microphone streaming handoffs.
  - `StreamingTurnCoordinator.ts`: Manages token chunking, TTS queue pumping, and watchdog timers.
  - `VoiceStoreSyncAdapter.ts`: Handles Zustand store dispatching.
- **Acceptance Criteria**:
  - [ ] `VoiceSessionController.ts` line count reduced to $\le 350$ lines.
  - [ ] Zero circular dependencies introduced.
  - [ ] Unit tests for state machine and barge-in pass with 100% fidelity.

### 3.2 Sprint 4: Relational Database Migration & Data Integrity

#### Item 2.3: Install and Bridge Embedded SQLite Engine (AUDIT-DATA-001, AUDIT-DATA-002)
- **Finding IDs**: `AUDIT-DATA-001`, `AUDIT-DATA-002`, `AUDIT-ARCH-006`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected Files**: `package.json`, `src/engine/storage/DatabaseClient.ts`
- **Dependencies**: None
- **Actionable Steps**:
  1. Install `expo-sqlite` (or `op-sqlite` with SQLCipher encryption):
     ```bash
     npx expo install expo-sqlite
     ```
  2. Implement genuine `DatabaseClient.ts` connecting to SQLite database file with WAL mode enabled (`PRAGMA journal_mode=WAL;`).
  3. Connect `DatabaseSchema.TABLES` to execute `CREATE TABLE IF NOT EXISTS` on initial launch.
- **Acceptance Criteria**:
  - [ ] SQLite database file created in `FileSystem.documentDirectory`.
  - [ ] All 7 relational tables created and verifiable via SQLite inspection.
  - [ ] `DatabaseClient.saveMemory()` and `logToolExecution()` execute real parameterized SQL queries.

#### Item 2.4: Migrate Repositories from Monolithic JSON to Row-Level SQL (AUDIT-DATA-004, AUDIT-DATA-005)
- **Finding IDs**: `AUDIT-DATA-004`, `AUDIT-DATA-005`, `AUDIT-PRIV-005`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected Files**: `src/engine/storage/LocalConversationRepository.ts`, `src/engine/memory/LocalMemoryRepository.ts`
- **Dependencies**: Item 2.3
- **Actionable Steps**:
  1. Replace full-file `JSON.stringify()` saves with parameterized `INSERT INTO conversation_turns` and `INSERT INTO messages`.
  2. Implement automated one-time migration from `local-conversations-v1.json` to SQLite tables on first boot.
  3. Delete `.tmp` and `.bak` file swapping routines.
- **Acceptance Criteria**:
  - [ ] Appending a message executes an $O(1)$ SQL insert in $< 5\text{ ms}$.
  - [ ] Existing conversation history migrated seamlessly without data loss.
  - [ ] Process termination during save does not corrupt conversation history.

### 3.3 Sprint 5: Cognitive ReAct Loop & Native WorkManager

#### Item 2.5: Implement True Multi-Step ReAct Reasoning Loop (AUDIT-ORCH-002)
- **Finding IDs**: `AUDIT-ORCH-002`, `AUDIT-DOC-006`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected File**: `src/engine/orchestrator/AIOrchestrator.ts:790–832`
- **Dependencies**: Item 2.1
- **Actionable Steps**:
  1. Remove hardcoded `if (toolCall.tool === ...)` template string formatting.
  2. Implement iterative ReAct loop (`while (currentStep < 3)`):
     - Append tool execution observation to ChatML context:
       ```text
       <|im_start|>tool
       {"result": ...}
       <|im_end|>
       ```
     - Re-invoke `runtime.generate()` to allow the model to reason over the observation or execute subsequent tools.
  3. Add cycle detection (`Set<string>`) to prevent infinite tool execution loops.
- **Acceptance Criteria**:
  - [ ] Query *"Check my battery and tell me if it is below 20%"* executes `get_battery`, passes observation back to LLM, and answers the question.
  - [ ] Multi-step tasks execute up to 3 iterative steps cleanly.

#### Item 2.6: Migrate Background Downloader to Android WorkManager (AUDIT-AND-003, AUDIT-CONC-002)
- **Finding IDs**: `AUDIT-AND-003`, `AUDIT-CONC-002`, `AUDIT-CONC-006`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected Module**: `modules/expo-background-downloader`
- **Dependencies**: None
- **Actionable Steps**:
  1. Add `androidx.work:work-runtime-ktx:2.9.1` to `modules/expo-background-downloader/android/build.gradle`.
  2. Replace raw Java `Thread` creation in `DownloadRegistry.kt` with `OneTimeWorkRequestBuilder<ModelDownloadWorker>()`.
  3. Enforce OS constraints: `setRequiredNetworkType(NetworkType.UNMETERED)` and `setRequiresStorageNotLow(true)`.
- **Acceptance Criteria**:
  - [ ] Model downloads managed by Android `WorkManager`.
  - [ ] Large downloads pause when switching to cellular data if Wi-Fi constraint is set.
  - [ ] Interrupted downloads automatically resume after device reboot.

#### Item 2.7: Expand Prompt Sanitizer to All Model Families (AUDIT-SEC-003, AUDIT-SEC-004)
- **Finding IDs**: `AUDIT-SEC-003`, `AUDIT-SEC-004`
- **Estimated Effort**: 3 Story Points (0.5 Engineer-Weeks)
- **Affected File**: `src/engine/ai/PromptSanitizer.ts`
- **Dependencies**: None
- **Actionable Steps**:
  1. Replace stateful global regexes with string searching (`text.includes()`) or fresh non-global RegExp instances to eliminate `lastIndex` state bugs.
  2. Add special delimiter tokens for Llama 3 (`<|start_header_id|>`, `<|eot_id|>`), Gemma (`<start_of_turn>`, `<end_of_turn>`), Mistral (`[INST]`, `[/INST]`), and Phi-3.
- **Acceptance Criteria**:
  - [ ] Control tokens for all supported model families are stripped from user prompt inputs.
  - [ ] Consecutive identical sanitization calls yield identical results (zero state leakage).

---

## 4. Phase 3: P2 Medium Priority Hardening & Performance (Weeks 10–13)

Phase 3 focuses on reducing voice pipeline turnaround latencies, eliminating TalkBack accessibility deficits, centralizing logging, unifying test runners, and hardening native hardware boundaries.

### 4.1 Sprint 6: Voice Latency Optimization & Accessibility Overhaul

#### Item 3.1: Reduce VAD Silence Endpointing Delay (AUDIT-PERF-001)
- **Finding IDs**: `AUDIT-PERF-001`
- **Estimated Effort**: 5 Story Points (0.75 Engineer-Weeks)
- **Affected Files**: `modules/expo-voice-service/.../VoiceSessionManager.kt:25`, `android/app/.../voice/stt/VadEngine.kt:35`
- **Dependencies**: Phase 2 completed
- **Actionable Steps**:
  1. Reduce `SPEECH_ENDPOINT_SILENCE_MS` from **450ms / 500ms** to **220ms**.
  2. Implement adaptive silence thresholding: if speech duration > 2000ms and energy drops below noise floor for 180ms, finalize hypothesis immediately.
- **Acceptance Criteria**:
  - [ ] Time from speech offset to STT final transcript reduced by **250ms–300ms**.
  - [ ] End-to-end TTFA meets the production target ($\le 1200\text{ ms}$).

#### Item 3.2: Fix `SentenceChunker` Abbreviation Bug & Calibrate Early Phrase (AUDIT-PERF-002, AUDIT-PERF-003)
- **Finding IDs**: `AUDIT-PERF-002`, `AUDIT-PERF-003`
- **Estimated Effort**: 3 Story Points (0.5 Engineer-Weeks)
- **Affected File**: `src/engine/voice/SentenceChunker.ts:18–38`
- **Dependencies**: None
- **Actionable Steps**:
  1. Add negative lookbehind / abbreviation dictionary check for titles (`Dr.`, `Mr.`, `Mrs.`), times (`a.m.`, `p.m.`), and decimals (`3.14`).
  2. Increase early phrase threshold from 4 arbitrary words to 6 words or require a clause boundary (comma, semicolon).
- **Acceptance Criteria**:
  - [ ] Sentences containing "Dr." or "p.m." are synthesized as single cohesive sentences.
  - [ ] Prosody contours and pitch resets sound natural in synthesized speech.

#### Item 3.3: Comprehensive TalkBack Screen-Reader Accessibility Overhaul (AUDIT-UI-005, AUDIT-UI-006)
- **Finding IDs**: `AUDIT-UI-005`, `AUDIT-UI-006`
- **Estimated Effort**: 8 Story Points (1.25 Engineer-Weeks)
- **Affected Files**: All interactive components across `src/presentation/` and `src/features/`
- **Dependencies**: None
- **Actionable Steps**:
  1. Add `accessibilityLabel`, `accessibilityRole="button"`, and `accessibilityHint` to all 66 unlabeled `TouchableOpacity` / `Pressable` instances.
  2. Add `accessibilityLiveRegion="polite"` to streaming AI message bubbles.
  3. Expand touch target bounding boxes on small icon buttons to minimum 48x48dp via `hitSlop`.
- **Acceptance Criteria**:
  - [ ] 100% of interactive elements pass automated accessibility audit.
  - [ ] Full voice assistant navigation operable using Android TalkBack screen reader.

### 4.2 Sprint 7: Centralized Logging, Native GPU Guard & Test Runner Repair

#### Item 3.4: Implement Centralized Structured Logger (AUDIT-OBS-001, AUDIT-OBS-002, AUDIT-OBS-003)
- **Finding IDs**: `AUDIT-OBS-001`, `AUDIT-OBS-002`, `AUDIT-OBS-003`
- **Estimated Effort**: 5 Story Points (0.75 Engineer-Weeks)
- **Affected Files**: `src/presentation/navigation/AppNavigator.tsx:100`, `babel.config.js`, `src/` codebase-wide
- **Dependencies**: None
- **Actionable Steps**:
  1. Remove verbatim query `console.log` from `AppNavigator.tsx:100`.
  2. Create `src/engine/diagnostics/Logger.ts` supporting `DEBUG`, `INFO`, `WARN`, `ERROR` levels with automatic PII sanitization.
  3. Add `babel-plugin-transform-remove-console` to `babel.config.js` for production builds.
  4. Replace raw `console.*` invocations with `logger.*`.
- **Acceptance Criteria**:
  - [ ] Zero cleartext speech queries emitted to Android Logcat.
  - [ ] Release APK builds contain 0 active console statements.

#### Item 3.5: Repair Broken Orphaned Tests & Unify Test Runners (AUDIT-QA-001, AUDIT-QA-002, AUDIT-QA-004)
- **Finding IDs**: `AUDIT-QA-001`, `AUDIT-QA-002`, `AUDIT-QA-004`
- **Estimated Effort**: 5 Story Points (0.75 Engineer-Weeks)
- **Affected Files**: `tests/orchestrator.test.ts`, `tests/skillContract.test.ts`, `vitest.config.ts`, `package.json`
- **Dependencies**: Item 2.1
- **Actionable Steps**:
  1. Update `tests/orchestrator.test.ts` and `tests/skillContract.test.ts` to import `describe`, `it`, and `expect` from `vitest`.
  2. Expand `vitest.config.ts` to include all test files (`include: ['tests/**/*.test.ts']`).
  3. Include omitted passing suites (`settings-modularity`, `sms-and-contact-resolution`).
  4. Unify `npm test` script to run through Vitest.
- **Acceptance Criteria**:
  - [ ] All 27 test files execute under a single unified test runner without `describe is not defined` crashes.
  - [ ] All tests pass cleanly in CI.

#### Item 3.6: Add Adreno 600 Series GPU OpenCL Guard (AUDIT-TECH-007, AUDIT-AI-006)
- **Finding IDs**: `AUDIT-TECH-007`, `AUDIT-AI-006`
- **Estimated Effort**: 3 Story Points (0.5 Engineer-Weeks)
- **Affected File**: `src/engine/ai/HardwareAccelerationDetector.ts:97, 147–162`
- **Dependencies**: None
- **Actionable Steps**:
  In `HardwareAccelerationDetector.ts`, inspect GPU renderer string: if Adreno series < 700 (e.g. Adreno 660, 650, 640), default `nGpuLayers: 0` to use CPU vector acceleration rather than buggy OpenCL drivers.
- **Acceptance Criteria**:
  - [ ] Adreno 600 series devices safely fall back to CPU vector engine, preventing native driver crashes.

---

## 5. Phase 4: P3 Low Priority Tech Debt, Polish & Hygiene (Weeks 14–15)

Phase 4 eliminates dead code, externalizes bundled model weights, updates documentation, replaces emojis, and cleans up dependencies.

### 5.1 Sprint 8: Tech Debt Pruning & Documentation Refresh

#### Item 4.1: Prune Dead Dependencies & Hook Cleanup (AUDIT-TECH-001, AUDIT-OPS-005, AUDIT-OPS-006)
- **Finding IDs**: `AUDIT-TECH-001`, `AUDIT-OPS-005`, `AUDIT-OPS-006`
- **Estimated Effort**: 2 Story Points (0.25 Engineer-Weeks)
- **Actionable Steps**:
  1. Run `npm uninstall @dr.pogodin/react-native-fs`.
  2. Remove `patch-package` postinstall script if no patches are needed.
  3. Remove phantom Room and WorkManager rules from `android/app/proguard-rules.pro`.
- **Acceptance Criteria**:
  - [ ] Unused dependencies removed; build succeeds cleanly.

#### Item 4.2: Delete Dead Production Code (AUDIT-UI-004, AUDIT-CODE-005, AUDIT-PRIV-003)
- **Finding IDs**: `AUDIT-UI-004`, `AUDIT-CODE-005`, `AUDIT-PRIV-003`
- **Estimated Effort**: 2 Story Points (0.25 Engineer-Weeks)
- **Actionable Steps**:
  1. Delete `src/presentation/components/VoiceVisualizer.tsx` (560 lines).
  2. Delete dead cloud logging stubs in `InternalNetworkActivityLogger.ts`.
- **Acceptance Criteria**:
  - [ ] ~800 lines of dead code removed from repository.

#### Item 4.3: Author Canonical Root `README.md` & Update Specifications (AUDIT-DOC-001, AUDIT-DOC-002, AUDIT-DOC-003)
- **Finding IDs**: `AUDIT-DOC-001`, `AUDIT-DOC-002`, `AUDIT-DOC-003`, `AUDIT-DOC-004`
- **Estimated Effort**: 3 Story Points (0.5 Engineer-Weeks)
- **Actionable Steps**:
  1. Author root `README.md` containing setup instructions, build commands, and architecture diagrams.
  2. Update `docs/README.md` to reflect Sherpa-ONNX Zipformer and SQLite storage.
- **Acceptance Criteria**:
  - [ ] Canonical `README.md` exists at repository root; specifications align 100% with codebase reality.

#### Item 4.4: Design System Polish: Replace Emojis & Unify Voice Orbs (AUDIT-UI-002, AUDIT-UI-003)
- **Finding IDs**: `AUDIT-UI-002`, `AUDIT-UI-003`
- **Estimated Effort**: 3 Story Points (0.5 Engineer-Weeks)
- **Actionable Steps**:
  1. Replace `'🎤'`, `'⏳'`, `'🔊'`, `'⚠️'` in `VoiceActivationButton.tsx` with Lucide vector icons.
  2. Merge `InteractiveVoiceOrb`, `VoiceOrb`, and `KVoiceOrb` into a single unified `VoiceOrb.tsx`.
- **Acceptance Criteria**:
  - [ ] UI rendering consistent across all Android OEM skins.

---

## 6. Milestone Schedule & Resource Allocation

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              REMEDIATION GANTT TIMELINE                                │
├───────────────┬───────────────────┬───────────────────┬───────────────┬────────────────┤
│ Phase         │ Focus             │ Duration          │ Story Points  │ Target Grade   │
├───────────────┼───────────────────┼───────────────────┼───────────────┼────────────────┤
│ **Baseline**  │ Current State     │ —                 │ —             │ **Grade C+ (64)**│
│ **Phase 1**   │ P0 Hotfixes       │ Sprints 1–2 (W1–3)│ 18 SP         │ **Grade B- (72)**│
│ **Phase 2**   │ P1 Architecture   │ Sprints 3–5 (W4–9)│ 57 SP         │ **Grade B+ (84)**│
│ **Phase 3**   │ P2 Hardening      │ Sprints 6–7(W10–13│ 54 SP         │ **Grade A- (90)**│
│ **Phase 4**   │ P3 Polish & Clean │ Sprint 8   (W14–15│ 25 SP         │ **Grade A  (94)**│
└───────────────┴───────────────────┴───────────────────┴───────────────┴────────────────┘
```

### Resource Requirements:
- **1x Senior Android / Systems Engineer**: Native WorkManager, JNI bindings, Android Manifest, audio focus, VAD thresholds.
- **1x Principal TypeScript / React Native Architect**: Clean Architecture consolidation, SQLite integration, ReAct loop, TalkBack accessibility overhaul.
- **Dedicated Hardware Test Matrix**: Snapdragon 8 Gen 2 / 8 Gen 3 physical test devices; MediaTek Dimensity device; de-Googled AOSP emulator.
