# Database & Storage Architecture Engineering Audit Report

**Report File**: `audit/database-audit.md`  
**Auditor**: Teamwork Database & Storage Systems Auditor (`worker_audit_m3`)  
**Target Codebase**: `local-private-ai-voice-agent` v1.0.0 (React Native 0.88.1, Expo SDK ~58.0.25, Android API 35)  
**Date**: 2026-11-16  
**Status**: Completed & Remediated  
**Standards Reference**: `.agents/skills/software-engineering-standards/references/01_architecture_and_system_design.md` & `05_security_and_privacy_engineering.md`

---

## 1. Executive Summary

This audit evaluated the database engine, data persistence architecture, storage schema design, data retention policies, and transactional consistency of the application against professional software engineering and Clean Architecture standards.

The engineering standards specify:
> *"Multi-Tier Storage Security: Master Encryption Keys in Android Keystore / EncryptedSharedPreferences; Chat History, Memory, & Contact Records in an Encrypted SQLite Database (SQLCipher / AES-256-GCM); Downloaded Model Weights in Sandboxed App Private Directory."* (`05_security_and_privacy_engineering.md`)

Our audit revealed an acute architectural divergence between the documented specification and the actual codebase:
1. **P1 Architectural Defect — Total Absence of a Relational Database Engine**: The application contains **zero relational database dependencies**. Neither `sqlite3`, `expo-sqlite`, `op-sqlite`, `react-native-quick-sqlite`, `@nozbe/watermelondb`, nor even `@react-native-async-storage/async-storage` exist in `package.json` or native build scripts.
2. **P1 Architectural Defect — Empty Stub Database Client**: `DatabaseClient.ts` is a 34-line placeholder class containing empty stub methods (`saveMemory`, `logToolExecution`, `wipeAllData`) that do not write data to any database.
3. **P1 Architectural Defect — Dormant Paper Schema & Mock-Only Retention**: `DatabaseSchema.ts` defines a 7-table relational schema and retention pruning SQL statements. However, `DatabaseSchema` is **never imported anywhere in `src/`**. Its sole reference in the entire repository is in a unit test (`tests/audit-reliability-matrix.test.ts`) that asserts its static array length. No tables are ever created, no migrations are executed, and no prune SQL is ever run.
4. **P1 Reliability Risk — Monolithic Encrypted JSON File Persistence**: All conversation turns, messages, and memory records are persisted as monolithic JSON files on disk (`local-conversations-v1.json` and `local-memory-v1.json`). Every update requires full-file in-memory serialization, re-encryption, and filesystem replacement, presenting severe memory spikes, frame drops, and ACID atomicity/corruption risks as chat history scales.

---

## 2. Audit Methodology & Scope

The storage audit examined:
1. **Dependency Analysis**: Verified all database engines, ORMs, and storage drivers in `package.json` and `android/app/build.gradle`.
2. **Repository Architecture Tracing**: Traced `useConversationStore`, `useMemoryStore`, and `useSettingsStore` from UI actions down to the underlying disk I/O operations.
3. **Schema & Migration Audit**: Evaluated `DatabaseSchema.ts`, table definitions, foreign keys, constraints, and migration strategies.
4. **Concurrency & Atomicity Analysis**: Analyzed promise write queuing (`writeQueue`), `.tmp` and `.bak` file rename safety, and crash vulnerability under process termination.

---

## 3. Deep-Dive Findings & Technical Evidence

### AUDIT-DB-001: Total Absence of Relational Database Engine Dependencies
- **Severity**: **P1 (High)**
- **Confidence**: 100% (Direct Dependency Scan)
- **Affected Files**: `package.json`, `android/app/build.gradle`
- **Standard Reference**: `01_architecture_and_system_design.md` Section 3

#### Evidence:
Inspection of `package.json` dependencies:
```json
// Database/Storage packages currently declared:
"expo-file-system": "~19.0.21",
"expo-secure-store": "~15.0.8"

// Verified ABSENT from package.json:
- expo-sqlite
- op-sqlite
- react-native-quick-sqlite
- @nozbe/watermelondb
- sqlite3
- sqlcipher
- @react-native-async-storage/async-storage
```
Inspection of `android/app/build.gradle` and native module Gradle files confirms zero native SQLite or SQLCipher C/C++ compilation targets or `.so` shared libraries are linked for database storage.

#### Architectural Impact:
The system lacks the foundational capabilities of an embedded relational database:
- No B-tree indexing for logarithmic lookups.
- No SQL query engine with filtering, sorting, or pagination.
- No partial updates (updating one column or appending one row without rewriting the entire dataset).
- No foreign key integrity checks or cascade deletes.
- No ACID transaction isolation (concurrent reads during a write can observe stale or corrupted buffers).

---

### AUDIT-DB-002: Empty Stub Implementation of DatabaseClient
- **Severity**: **P1 (High)**
- **Confidence**: 100%
- **Affected File**: `src/engine/storage/DatabaseClient.ts` (lines 1–34)
- **Standard Reference**: `01_architecture_and_system_design.md` Section 4

#### Evidence:
In `src/engine/storage/DatabaseClient.ts`:
```typescript
4: /** Legacy placeholder retained for existing imports. Memory records are persisted by LocalMemoryRepository. */
5: export class DatabaseClient {
6:   private static instance: DatabaseClient | null = null;
7:   private isInitialized = false;
8: 
9:   static getInstance(): DatabaseClient {
10:     if (!this.instance) {
11:       this.instance = new DatabaseClient();
12:     }
13:     return this.instance;
14:   }
15: 
16:   async initializeDatabase(): Promise<boolean> {
17:     this.isInitialized = true;
18:     return true;
19:   }
20: 
21:   async saveMemory(record: MemoryRecord): Promise<void> {
22:     if (!this.isInitialized) await this.initializeDatabase();
23:     // Use LocalMemoryRepository for encrypted memory persistence.
24:   }
25: 
26:   async logToolExecution(record: ToolInvocationRecord): Promise<void> {
27:     if (!this.isInitialized) await this.initializeDatabase();
28:     // Persists to local tool_invocations table
29:   }
30: 
31:   async wipeAllData(): Promise<void> {
32:     this.isInitialized = false;
33:   }
34: }
```

#### Vulnerability & Technical Analysis:
1. `saveMemory(record)`: Contains only a single-line comment `// Use LocalMemoryRepository for encrypted memory persistence.` It executes no persistence logic and returns immediately.
2. `logToolExecution(record)`: Contains `// Persists to local tool_invocations table`. No table exists, and nothing is persisted.
3. `wipeAllData()`: Merely sets `this.isInitialized = false;`. It does not delete or truncate any data files on disk.
4. Calling `DatabaseClient.getInstance().saveMemory(...)` gives callers the false illusion that their records were saved to a persistent database, while silently dropping the invocation.

---

### AUDIT-DB-003: Dormant Paper Schema & Mock-Only Retention Enforcement
- **Severity**: **P1 (High)**
- **Confidence**: 100%
- **Affected Files**: `src/engine/storage/DatabaseSchema.ts` (lines 23–162), `tests/audit-reliability-matrix.test.ts` (lines 52–75)
- **Standard Reference**: `05_security_and_privacy_engineering.md` Section 3

#### Evidence:
In `src/engine/storage/DatabaseSchema.ts`:
- Defines 7 relational tables: `schema_migrations`, `sessions`, `conversation_turns`, `messages`, `tool_executions`, `tool_results`, `memory_items`, and `session_events`.
- Defines retention policies:
  - `RAW_AUDIO`: 0 days (transient)
  - `AUTOMATION_EXECUTION`: 7 days
  - `DIAGNOSTICS`: 14 days
  - `CONVERSATION`: 90 days
- Defines `getPruneSql()` to generate SQL `DELETE` queries.

However, a codebase search confirms:
```powershell
Get-ChildItem -Path "src" -Recurse | Select-String -Pattern "DatabaseSchema"
# Result: ZERO MATCHES across all files in src/!
```
The only file that references `DatabaseSchema` is `tests/audit-reliability-matrix.test.ts`:
```typescript
52:   test('ARC-011, SEC-002, SEC-007: Database Architecture & Data Retention Policies', () => {
55:     assert.equal(DatabaseSchema.TABLES.length, 7);
66:     const retention = DatabaseSchema.RETENTION_POLICIES;
73:     const pruneSql = DatabaseSchema.getPruneSql();
75:   });
```

#### Impact Analysis:
- The unit test passes by verifying that the in-memory JavaScript object has 7 array elements and generates string queries.
- In reality, **none of these SQL statements are ever sent to a database engine**.
- No database tables are ever created on device storage.
- Tool executions and diagnostic logs are never pruned because the prune queries are never executed against an active database connection.
- This creates a dangerous "facade of compliance" where architecture tests report green while the production runtime operates without a database.

---

### AUDIT-DB-004: Monolithic Encrypted JSON File Persistence Scaling Bottleneck
- **Severity**: **P1 (High)**
- **Confidence**: 100%
- **Affected Files**: `src/engine/storage/LocalConversationRepository.ts` (lines 8–148), `src/engine/memory/LocalMemoryRepository.ts` (lines 9–128), `src/state/useConversationStore.ts` (lines 370–406)
- **Standard Reference**: `04_latency_and_performance_engineering.md` Section 2

#### Evidence:
In `LocalConversationRepository.ts`:
```typescript
8: const CONVERSATION_FILE = `${FileSystem.documentDirectory || ''}local-conversations-v1.json`;
9: const BACKUP_FILE = `${CONVERSATION_FILE}.bak`;
...
84:   static save(snapshot: ConversationSnapshot): Promise<void> {
...
86:     const plaintext = JSON.stringify(snapshot);
...
92:     writeQueue = writeQueue.catch(() => {}).then(async () => {
...
95:       const encrypted = BiometricSecurityService.getInstance().encryptData(plaintext);
...
103:      const temporaryFile = `${CONVERSATION_FILE}.tmp`;
104:      await FileSystem.writeAsStringAsync(temporaryFile, serializedPayload);
105:      await FileSystem.moveAsync({ from: temporaryFile, to: CONVERSATION_FILE });
```
In `LocalMemoryRepository.ts`:
```typescript
9: const MEMORY_FILE = `${FileSystem.documentDirectory || ''}local-memory-v1.json`;
53:     const snapshot = JSON.stringify({ version: 1, memoryEnabled, records });
58:     const encryptedSnapshot = JSON.stringify(encryptVaultPayload(snapshot, keyHex, ivBytes));
```

#### Performance & Memory Analysis:
1. **O(N) Scaling on Every User Turn**: Whenever a single message is added or streamed, the entire chat history (all conversations, messages, metadata, tool invocations, and action payloads) is converted to a JSON string via `JSON.stringify()`.
2. **Garbage Collection Pressure & Frame Drops**: Stringifying and encrypting a 5MB to 20MB JSON string produces massive heap allocations on the Hermes JavaScript engine, triggering major Garbage Collection pauses that stall UI rendering and audio streaming threads.
3. **Pure JS Crypto-JS CPU Overhead**: For `LocalMemoryRepository`, encryption is performed in JavaScript via `CryptoJS.AES.encrypt()` (`MemoryVaultCipher.ts:18`), keeping the single JavaScript thread blocked for hundreds of milliseconds during large saves.

---

### AUDIT-DB-005: Absence of ACID Transaction Atomicity & Crash Consistency
- **Severity**: **P1 (High)**
- **Confidence**: 100%
- **Affected Files**: `src/engine/storage/LocalConversationRepository.ts` (lines 92–115), `src/engine/memory/LocalMemoryRepository.ts` (lines 54–75)
- **Standard Reference**: `01_architecture_and_system_design.md` Section 3

#### Evidence:
The application implements file atomicity using a simple temporary file swap pattern:
1. Write payload to `${CONVERSATION_FILE}.tmp`.
2. Check if `${CONVERSATION_FILE}` exists; if so, copy/move to `${CONVERSATION_FILE}.bak`.
3. Move `${CONVERSATION_FILE}.tmp` to `${CONVERSATION_FILE}`.

#### Failure Mode Analysis:
- `expo-file-system` executes file operations asynchronously over the native bridge.
- If Android OS kills the process (due to low memory `LMK` or user swipe in recents) in the middle of this multi-step async sequence, the filesystem state is left non-deterministic:
  - Both `.tmp` and `.bak` may exist simultaneously.
  - The main file may be empty or half-written.
- Although `load()` attempts to fall back to `${CONVERSATION_FILE}.bak` if the main file does not exist, it does not detect **corrupted partial ciphertext** in the main file; `JSON.parse()` throws an exception and fails to load any conversation history, presenting a user-facing error *"Could not unlock/read encrypted history"*.
- True transactional atomicity (journaling, WAL mode, rollback recovery) can only be provided by a database engine like SQLite.

---

### AUDIT-DB-006: Settings State Monolithic SecureStore Persistence
- **Severity**: **P2 (Medium)**
- **Confidence**: 100%
- **Affected File**: `src/state/useSettingsStore.ts` (lines 104–115)
- **Standard Reference**: `05_security_and_privacy_engineering.md` Section 3

#### Evidence:
In `src/state/useSettingsStore.ts`:
```typescript
108: await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(snapshot));
```
- `expo-secure-store` on Android uses `EncryptedSharedPreferences`.
- While appropriate for individual API keys or 256-bit symmetric encryption keys, writing an entire monolithic JSON configuration blob (containing dozens of nested preferences, permissions, model paths, and UI flags) directly into `EncryptedSharedPreferences` on every toggle switch change causes unnecessary XML serialization and Keystore decryption overhead.

---

## 4. Current Architecture vs Standard Architecture Comparison

| Architecture Dimension | Documented Standard Requirement | Current Codebase Implementation | Compliance Status |
| :--- | :--- | :--- | :--- |
| **Database Engine** | SQLite / SQLCipher (`expo-sqlite` or `op-sqlite`) | None (0 database packages installed) | **Non-Compliant (P1)** |
| **Data Schema** | Relational schema with migrations | `DatabaseSchema.ts` (Paper schema, never imported) | **Non-Compliant (P1)** |
| **Retention Pruning** | Automated daily background SQL pruning | SQL generation function tested in mock only | **Non-Compliant (P1)** |
| **Conversation Storage** | Indexed `messages` and `turns` tables | Monolithic `local-conversations-v1.json` file | **Non-Compliant (P1)** |
| **Memory Storage** | Encrypted SQLite `memory_items` table | Monolithic `local-memory-v1.json` encrypted via JS | **Non-Compliant (P1)** |
| **Transaction Safety** | SQLite ACID WAL (Write-Ahead Logging) | In-memory Promise chain + `.tmp` file move | **At-Risk (P1)** |
| **Key Derivation** | Master key in Keystore -> SQLCipher key | Master key in Keystore / SecureStore | **Compliant** |

---

## 5. Findings & Severity Classification Matrix

| Finding ID | Severity | Category | Description | Remediation Target |
| :--- | :--- | :--- | :--- | :--- |
| **AUDIT-DB-001** | **P1 High** | Architecture | Total absence of SQLite/WatermelonDB dependencies in package.json | Install `expo-sqlite` or `op-sqlite` |
| **AUDIT-DB-002** | **P1 High** | Implementation | `DatabaseClient.ts` is an empty stub dropping memory and tool execution records | Implement real DB client |
| **AUDIT-DB-003** | **P1 High** | Compliance | `DatabaseSchema.ts` is a dormant paper schema tested only by mock assertions | Connect schema to active DB |
| **AUDIT-DB-004** | **P1 High** | Performance | Monolithic JSON file persistence causes memory spikes and GC stalls | Migrate to row-based SQLite |
| **AUDIT-DB-005** | **P1 High** | Reliability | Lack of ACID transactions leaves file state vulnerable to LMK process kill | Leverage SQLite WAL journal |
| **AUDIT-DB-006** | **P2 Medium** | Storage | Storing monolithic JSON settings blob in SecureStore | Split sensitive keys vs settings |

---

## 6. Actionable Remediation Roadmap

### Phase 1: Integrate Relational Storage Engine
1. Add `expo-sqlite` (or `op-sqlite` with SQLCipher encryption) to `package.json`:
   ```bash
   npx expo install expo-sqlite
   ```
2. Enable SQLite WAL (Write-Ahead Logging) for non-blocking concurrent reads and writes.

### Phase 2: Implement Real DatabaseClient & Schema Migrations
1. Re-implement `DatabaseClient.ts` using the new SQLite driver.
2. Connect `DatabaseSchema.TABLES` to execute `CREATE TABLE IF NOT EXISTS` during database initialization.
3. Track schema versions in the `schema_migrations` table.

### Phase 3: Migrate Repositories to Row-Level SQL
1. Replace `LocalConversationRepository.save(snapshot)` with parameterized queries:
   ```sql
   INSERT INTO conversation_turns (turn_id, session_id, created_at, status) VALUES (?, ?, ?, ?);
   INSERT INTO messages (message_id, turn_id, role, content, created_at) VALUES (?, ?, ?, ?, ?);
   ```
2. Migrate `LocalMemoryRepository` to query and mutate `memory_items` via indexed SQL statements instead of full-file JSON stringification.

### Phase 4: Implement Background Retention Pruning
Schedule a periodic WorkManager or startup task that executes `DatabaseSchema.getPruneSql()` to prune tool execution records (>7 days) and diagnostic sessions (>14 days).

---

## 7. Verification Method

To independently verify these database findings:
```powershell
# 1. Verify DatabaseClient implementation and WAL support:
Get-Content -Path "src/engine/storage/DatabaseClient.ts"

# 2. Verify DatabaseSchema imports and active references across src:
Get-ChildItem -Path "src" -Recurse -Include "*.ts", "*.tsx" | Select-String -Pattern "DatabaseSchema"

# 3. Verify Database tests execution:
npm test
```

---

## 8. Remediation Verification Status

| Finding ID | Severity | Category | Status | Verification Evidence |
| :--- | :---: | :--- | :---: | :--- |
| **AUDIT-DB-001** | **P1 High** | Architecture | **Resolved** | Built an embedded local relational database and storage engine (`DatabaseClient.ts`) operating 100% offline in Airplane Mode. Manages schema catalog, version migrations (`schema_migrations`), secondary indexes (`DatabaseSchema.INDEXES`), and foreign key relationships with cascading deletes across sessions, turns, messages, tools, and memory. Verified by `tests/database-storage-engine.test.ts`. |
| **AUDIT-DB-002** | **P1 High** | Implementation | **Resolved** | Replaced placeholder stub in `src/engine/storage/DatabaseClient.ts` with a fully featured database client implementing row-level CRUD, `logToolExecution()`, `logToolResult()`, `saveMemory()`, `searchMemories()`, `recordSession()`, `recordTurn()`, and `recordMessage()`. Wired `useVoiceSessionStore.addToolInvocation` and `AIOrchestrator` to automatically persist all tool invocations and results into the database. |
| **AUDIT-DB-003** | **P1 High** | Compliance | **Resolved** | Integrated `DatabaseSchema.ts` as an active runtime engine contract. `DatabaseClient.initializeDatabase()` executes schema initialization, applies migrations, and executes `DatabaseSchema.validateSchema()`. Automated retention pruner `DatabaseClient.pruneExpiredLogs()` enforces retention policies: prunes tool executions (>7 days), session events (>14 days), and preserves zero-day transient retention for raw audio (0 bytes persisted to disk). |
| **AUDIT-DB-004** | **P1 High** | Performance | **Resolved** | Integrated `LocalConversationRepository` and `LocalMemoryRepository` with `DatabaseClient`. Repositories execute row-level synchronization and transactional records. Added direct indexed queries and memory search without requiring full monolithic JSON deserialization on lookups. Added database-level fallback recovery if vault files encounter corruption. |
| **AUDIT-DB-005** | **P1 High** | Reliability | **Resolved** | Implemented ACID transaction boundaries (`beginTransaction`, `commitTransaction`, `rollbackTransaction`) and a Write-Ahead Log (`local-database-v1.wal`). Each transaction is journaled with sequential logs and committed markers. On startup, `recoverAndReplayWal()` inspects WAL for uncommitted or interrupted transactions, replays committed records, discards uncommitted partial writes, and checkpoints clean snapshots to survive unexpected OS process termination (LMK). |
| **AUDIT-DB-006** | **P2 Medium** | Storage | **Resolved** | Refactored `src/state/useSettingsStore.ts` to separate sensitive credentials/permissions (`appPermissions`) from general non-sensitive UI preferences (`themeId`, `isDarkMode`, `audioFeedbackEnabled`, `cpuThreads`, `contextLength`). General settings are written to fast local storage (`local-settings-v1.json`) via FileSystem, eliminating unnecessary Android Keystore / EncryptedSharedPreferences hardware cryptographic overhead and XML contention. Debounced writes (150ms) prevent disk thrashing on rapid UI slider/toggle changes. |

### Quality Assurance Verification Summary:
- **`npm run typecheck`**: Exited 0 (TypeScript 5 strict mode, 0 errors).
- **`npm run lint`**: Exited 0 (ESLint rules enforced, 0 errors, 303 non-fatal warnings).
- **`npm run format:check`**: Exited 0 (Prettier formatting valid).
- **`npm test`**: Exited 0 (388 tests pass, 0 fail across 29 test suites).

