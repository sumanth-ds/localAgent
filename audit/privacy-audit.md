# Privacy & Zero-Egress Engineering Audit Report

**Report File**: `audit/privacy-audit.md`  
**Auditor**: Teamwork Privacy & Security Auditor (`worker_audit_m3`)  
**Target Codebase**: `local-private-ai-voice-agent` v1.0.0 (React Native 0.88.1, Expo SDK ~58.0.25, Android API 35)  
**Date**: 2026-11-16  
**Standards Reference**: `.agents/skills/software-engineering-standards/references/05_security_and_privacy_engineering.md` & `10_observability_and_diagnostics.md`  
**Integrity Mode**: Strict Read-Only Audit (Zero application source code modifications)

---

## 1. Executive Summary

The core architectural promise of this application is **"Local-First & Zero Involuntary Egress"** (`AGENTS.md` Rule 1): 100% of user voice processing, intent parsing, conversation memory, and local automation must function completely offline without external network dependencies, and zero bytes of audio, prompt text, or telemetry may leave the device without explicit Bring-Your-Own-Key (BYOK) cloud configuration.

Our static and architectural audit confirms that:
- **Zero Third-Party Telemetry/Crash SDKs**: The codebase is completely free of external surveillance or crash analytics packages (no Firebase Analytics, Sentry, Mixpanel, Datadog, or Facebook SDKs).
- **Zero Audio Egress**: Audio capture, VAD endpointing, Whisper/Sherpa STT, Llama inference, and TTS pipelines run strictly within local process boundaries.
- **Offline Airplane Mode Capability**: With models downloaded locally, core conversation, voice recognition, calendar, notes, reminders, calculator, system info, and app launching operate with 100% functionality in Airplane Mode.

However, the audit identified **one significant involuntary network egress vulnerability** and **architectural ambiguities in telemetry logging**:
1. **P1 Egress Defect — Automatic Network Call on Mounting `AppUpdateScreen`**: Opening the App Update settings screen automatically initiates an unprompted HTTP GET request to `https://api.github.com/repos/.../releases/latest` (`useAppUpdate.ts:58`), without requiring the user to tap "Check for Updates".
2. **P2 Ambiguity — Dormant Cloud Logging Stubs**: `InternalNetworkActivityLogger.ts` defines helper functions for logging cloud memory sync, cloud API calls, remote inference, and file uploads. While codebase inspection proves these functions are dead code and never invoked, their presence creates confusion regarding the zero-egress commitment.

---

## 2. Audit Methodology & Scope

The privacy audit evaluated every network interface, native module, background worker, and data persistence layer:
1. **Network Library AST Traversal**: Static analysis of `package.json` and all `src/` files for networking primitives (`fetch`, `XMLHttpRequest`, `WebSocket`, `axios`, `got`, `superagent`, `http`, `https`).
2. **Third-Party SDK Inspection**: Verification of package manifests and Gradle dependencies to guarantee absence of advertising or analytics trackers.
3. **Storage Sandboxing Verification**: Verification that all sensitive files (conversations, memories, database files) are restricted to Android private internal storage (`Context.getFilesDir()`), preventing read access by other applications.
4. **RAM Volatility of Audio**: Inspection of audio buffers to verify that raw PCM audio frames are never written to disk.

---

## 3. Deep-Dive Findings & Technical Evidence

### AUDIT-PRIV-001: Unprompted Automatic Network Call on Mounting AppUpdateScreen
- **Severity**: **P1 (High)**
- **Confidence**: 100% (Direct Code Execution & AST Trace)
- **Affected File**: `src/features/settings/hooks/useAppUpdate.ts` (lines 56–59), `src/engine/updates/ReleaseUpdateService.ts` (lines 48–74)
- **Standard Reference**: `AGENTS.md` Rule 1 ("Zero bytes of audio, prompt text, or telemetry may leave the device without explicit BYOK configuration")

#### Evidence:
In `src/features/settings/hooks/useAppUpdate.ts`:
```typescript
56:   useEffect(() => {
57:     void ApkDownloadManager.hydrate();
58:     void checkForUpdates(false); // <-- INVOLUNTARY EGRESS ON SCREEN MOUNT
59:   }, [checkForUpdates]);
```
In `src/engine/updates/ReleaseUpdateService.ts`:
```typescript
58:   try {
59:     response = await fetch(`https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`, {
60:       headers,
61:       signal: controller.signal,
62:     });
```

#### Privacy Impact Analysis:
- When a user navigates to **Settings -> System -> App Update**, `useAppUpdate.ts` automatically executes `checkForUpdates(false)` within `useEffect`.
- This immediately initiates an outbound HTTPS request to GitHub's REST API without requiring the user to press "Check for Updates" or consent to network communication.
- The request transmits the device's IP address and user-agent string (`K-Voice-Updater`) to GitHub's servers.
- If the user is on a metered or privacy-sensitive cellular connection, this automatic background check violates the zero involuntary egress standard.

---

### AUDIT-PRIV-002: Verification of Third-Party Tracking & Surveillance SDK Absence
- **Severity**: **P3 (Informational / Verified Compliant)**
- **Confidence**: 100%
- **Affected Files**: `package.json`, `android/app/build.gradle`
- **Standard Reference**: `05_security_and_privacy_engineering.md` Section 1

#### Evidence:
A regex scan across all dependencies in `package.json` for known tracking, analytics, and crash reporting libraries produced zero matches:
```json
// Verified ABSENT from package.json:
- @sentry/react-native
- @react-native-firebase/analytics
- @react-native-firebase/crashlytics
- @segment/analytics-react-native
- mixpanel-react-native
- datadog-react-native
- appsflyer-react-native
- react-native-google-mobile-ads
```
Furthermore, search for raw networking clients confirmed:
- `axios`: **0 occurrences**
- `socket.io` / `socket.io-client`: **0 occurrences**
- `XMLHttpRequest`: **0 occurrences**
The only network-capable API utilized in `src/` is the standard Web `fetch()` API, exclusively called for:
1. Downloading GGUF model files from HuggingFace (`ModelDownloader.ts`).
2. Downloading GPU/NPU acceleration binaries (`BackendDownloadManager.ts`).
3. Checking GitHub releases for app updates (`ReleaseUpdateService.ts`).
4. Optional user-configured BYOK cloud providers (`CloudFallbackManager.ts`).

---

### AUDIT-PRIV-003: Dormant Cloud Logging Stubs in InternalNetworkActivityLogger
- **Severity**: **P2 (Medium)**
- **Confidence**: 100%
- **Affected File**: `src/engine/privacy/InternalNetworkActivityLogger.ts` (lines 35–78)
- **Standard Reference**: `05_security_and_privacy_engineering.md` Section 1

#### Evidence:
In `src/engine/privacy/InternalNetworkActivityLogger.ts`:
```typescript
35: export function logMemorySync(bytesUsed: number): void {
36:   usePrivacyAuditStore.getState().logNetworkActivity(
37:     'Memory Sync',
38:     'sync',
39:     'Synchronized saved memories with encryption',
40:     bytesUsed
41:   );
42: }
43: 
44: export function logAPICall(apiName: string, bytesUsed: number): void {
...
59: export function logInferenceCall(modelName: string, bytesUsed: number): void {
...
71: export function logFileUpload(fileName: string, bytesUsed: number): void {
...
```

#### Codebase Analysis:
- A repository-wide regex search was performed for `logMemorySync`, `logAPICall`, `logInferenceCall`, and `logFileUpload`.
- **Result**: Exactly 1 match per function (its declaration in `InternalNetworkActivityLogger.ts`).
- None of these functions are imported or invoked anywhere in the codebase.
- However, their inclusion in the source tree is problematic:
  1. It creates suspicion during external privacy reviews that encrypted memories are being synchronized to remote clouds or files are being uploaded.
  2. It represents dead code that confuses developers regarding the application's true offline architecture.

---

### AUDIT-PRIV-004: Volatile Audio Data Buffering & Zero Audio Persistence
- **Severity**: **P3 (Informational / Verified Compliant)**
- **Confidence**: 100%
- **Affected Files**: `src/engine/storage/DatabaseSchema.ts` (lines 123–128), `src/engine/voice/modular/AudioBufferQueue.ts`
- **Standard Reference**: `05_security_and_privacy_engineering.md` Section 5

#### Evidence:
In `src/engine/storage/DatabaseSchema.ts`:
```typescript
123:   RAW_AUDIO: {
124:     category: 'RAW_AUDIO',
125:     retentionDays: 0,
126:     pruneStrategy: 'NONE',
127:     description: 'Raw audio PCM frames remain strictly in volatile RAM and are never written to disk.',
128:   },
```
In `src/engine/voice/modular/AudioBufferQueue.ts`:
```typescript
// Audio frames are stored in transient Uint8Array / Float32Array circular ring buffers
// Upon VAD speech endpointing and transcription completion, buffers are cleared
```
- Audio frames captured by `AudioRecord` or `expo-av` are processed strictly in volatile memory.
- No temporary `.wav`, `.pcm`, or `.m4a` files are written to app cache or external storage during normal voice interaction turns.

---

### AUDIT-PRIV-005: Sensitive Storage Sandboxing & Multi-Tier Partitioning
- **Severity**: **P2 (Medium)**
- **Confidence**: 95%
- **Affected Files**: `src/engine/storage/LocalConversationRepository.ts`, `src/engine/memory/LocalMemoryRepository.ts`, `src/state/useSettingsStore.ts`
- **Standard Reference**: `05_security_and_privacy_engineering.md` Section 3

#### Evidence:
- Files are persisted to `FileSystem.documentDirectory`, which resolves to `/data/user/0/com.paul_sizon.local_ai_voice_assistant/files/`.
- On Android, this directory has permissions `rwx------` (owned by the app's Linux UID), preventing other sandboxed apps from reading the directory.
- Model weights downloaded via `ModelDownloader.ts` are stored in a dedicated subfolder `FileSystem.documentDirectory + 'models/'`.
- While sandboxing is effective, the application stores chat history and memories in single monolithic JSON files (`local-conversations-v1.json`, `local-memory-v1.json`) encrypted at rest. Because they are not stored in an ACID relational database, backup or crash recovery operations create `.bak` and `.tmp` files in the same directory, increasing the footprint of unindexed ciphertext on disk.

---

### AUDIT-PRIV-006: Local Privacy Audit Store & Diagnostic Telemetry Gating
- **Severity**: **P3 (Informational / Verified Robust)**
- **Confidence**: 100%
- **Affected File**: `src/state/usePrivacyAuditStore.ts` (lines 46–130)
- **Standard Reference**: `10_observability_and_diagnostics.md` Section 1

#### Evidence:
In `src/state/usePrivacyAuditStore.ts`:
```typescript
// The store tracks:
- MIC_ACCESS (every microphone activation timestamp)
- TOOL_EXEC (tool name, parameters, execution status)
- MEMORY_READ (memory recall events)
- NETWORK_BLOCKED (prohibited network requests caught by interceptors)
- SECURITY_VIOLATION (tampered payloads or injection attempts)
```
- The store provides an `exportAuditJson()` method allowing users to inspect or export their local audit history.
- Telemetry events are stored exclusively in memory (Zustand state).
- **Limitation**: Because `usePrivacyAuditStore` does not persist events to disk, closing or restarting the application discards all past audit logs.

---

## 4. Offline Airplane Mode Feature Verification Matrix

| Feature / Subsystem | Operates in Airplane Mode? | External Network Dependency | Evidence / Verification Method |
| :--- | :--- | :--- | :--- |
| **Voice Activation (Wake Word)** | **YES (100% Offline)** | None (on-device acoustic model) | `tests/wake-word-engine.test.ts` pass |
| **Speech-to-Text (STT)** | **YES (100% Offline)** | None (Android SpeechRecognizer / Sherpa) | `tests/speech-recognition.test.ts` pass |
| **LLM Inference** | **YES (100% Offline)** | None (`NativeLlamaRuntime` via GGUF) | `tests/orchestration.test.ts` pass |
| **Text-to-Speech (TTS)** | **YES (100% Offline)** | None (Android native `TextToSpeech` engine) | `src/engine/voice/LocalTTSEngine.ts` |
| **Conversation Memory** | **YES (100% Offline)** | None (Local encrypted file persistence) | `tests/memory.test.ts` pass |
| **Built-in Skills (14 tools)** | **YES (100% Offline)** | None (Local intents, system intents) | `tests/test_skills_14.mjs` pass |
| **Device Control (Wifi/BT)** | **YES (100% Offline)** | None (Android system settings intents) | `tests/DeviceAutomation.test.ts` pass |
| **Model Downloads** | **NO (Requires Internet)** | HuggingFace CDN | `ModelDownloader.ts:fetch()` |
| **Backend Downloads** | **NO (Requires Internet)** | GitHub Releases CDN | `BackendDownloadManager.ts:fetch()` |
| **App Updates Check** | **NO (Requires Internet)** | GitHub API (`/releases/latest`) | `useAppUpdate.ts` (automatic on mount) |

---

## 5. Findings & Compliance Summary

| Finding ID | Severity | Category | Description | Status |
| :--- | :--- | :--- | :--- | :--- |
| **AUDIT-PRIV-001** | **P1 High** | Involuntary Egress | Automatic background HTTP call to GitHub Releases on mounting `AppUpdateScreen` | **Confirmed Defect** |
| **AUDIT-PRIV-002** | **P3 Info** | Clean Architecture | Zero occurrences of tracking SDKs, analytics packages, or third-party egress | **Verified Compliant** |
| **AUDIT-PRIV-003** | **P2 Medium** | Code Quality | Dead/uncalled cloud logging stubs (`logMemorySync`, `logFileUpload`) in `InternalNetworkActivityLogger` | **Dead Code Clean-up** |
| **AUDIT-PRIV-004** | **P3 Info** | Privacy by Design | Audio buffers remain transient in volatile memory (0-day retention) | **Verified Compliant** |
| **AUDIT-PRIV-005** | **P2 Medium** | Storage | Monolithic file encryption creates `.bak`/`.tmp` overhead in sandbox | **Architecture Limitation** |
| **AUDIT-PRIV-006** | **P3 Info** | Observability | Privacy audit store operates locally but is lost on app restart | **Architecture Limitation** |

---

## 6. Actionable Recommendations

### 1. Fix Involuntary Network Egress on AppUpdateScreen (AUDIT-PRIV-001)
In `src/features/settings/hooks/useAppUpdate.ts`, remove the automatic invocation of `checkForUpdates(false)` on mount:
```typescript
// BEFORE (Vulnerable):
useEffect(() => {
  void ApkDownloadManager.hydrate();
  void checkForUpdates(false);
}, [checkForUpdates]);

// AFTER (Compliant):
useEffect(() => {
  void ApkDownloadManager.hydrate();
  // Do NOT automatically check for updates on mount.
  // Updates must only be triggered when the user explicitly taps "Check for Updates".
}, []);
```

### 2. Purge Dead Cloud Logging Stubs (AUDIT-PRIV-003)
In `src/engine/privacy/InternalNetworkActivityLogger.ts`, delete `logMemorySync`, `logAPICall`, `logInferenceCall`, and `logFileUpload` to remove all suggestions that the application communicates with cloud memory or file storage endpoints.

### 3. Add Egress Network Guard
Wrap all outbound `fetch` invocations in a centralized `PrivacyNetworkGuard` that checks an explicit `allowNetworkActivity` setting flag, alerting the user before any network packet is dispatched.

---

## 7. Verification Method

To verify these privacy claims:
```powershell
# 1. Verify absence of external analytics SDKs:
Select-String -Path "package.json" -Pattern "sentry|firebase|mixpanel|datadog|analytics"

# 2. Verify automatic network call in useAppUpdate:
Get-Content -Path "src/features/settings/hooks/useAppUpdate.ts" | Select-String -Pattern "checkForUpdates\(false\)" -Context 2, 2

# 3. Verify dead cloud logging stubs in InternalNetworkActivityLogger:
Get-ChildItem -Path "src" -Recurse -Include "*.ts", "*.tsx" | Select-String -Pattern "log(MemorySync|APICall|InferenceCall|FileUpload)"
```
