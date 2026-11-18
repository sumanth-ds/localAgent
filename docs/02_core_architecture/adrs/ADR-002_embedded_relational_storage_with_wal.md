# ADR-002: Embedded Relational Storage Engine with Write-Ahead Logging (WAL)

**Master Document ID:** DOC-ADR-002  
**Status:** Accepted  
**Date:** 2026-11-17  
**Author:** Database & Storage Systems Architect  
**Subsystem:** Storage & Persistence (`src/engine/storage/`)

---

## 1. Context & Problem Statement

Initial design specifications described a native SQLCipher database. However, in the initial codebase, native SQLite/SQLCipher was unbridged to TypeScript, resulting in monolithic JSON files (`local-conversations-v1.json`, `local-memory-v1.json`) written via `expo-file-system/legacy`.

Monolithic file persistence introduces severe failure modes on mobile devices:

1. **OOM & Process Termination (LMK)**: Writing complete conversation histories on every message creates garbage collection pressure and risk of corruption if the OS kills the process mid-write.
2. **Lack of ACID Guarantees**: Partial writes resulted in corrupted JSON files requiring fallback to `.bak` backups.
3. **No Relational Cascading**: Deleting a session did not automatically cascade to messages, turns, and tool execution logs.
4. **Keystore Contention**: Saving complete UI settings in `expo-secure-store` led to Keystore latency spikes during slider adjustments.

---

## 2. Decision Drivers

1. **ACID Consistency**: Transactions must be atomic, consistent, isolated, and durable against unexpected app termination.
2. **Crash Resilience**: Write-Ahead Logging (WAL) journal to recover uncommitted transactions on startup.
3. **Relational Schema**: Normalized tables for sessions, turns, messages, tool executions, and memories with foreign key cascading.
4. **Zero-Day Audio Retention**: Strict enforcement that raw audio is never written to persistent disk storage.
5. **Multi-Tier Performance**: High-frequency UI preferences must not compete with Keystore cryptographic hardware operations.

---

## 3. Considered Options

1. **Pure Native SQLCipher via OP-SQLite / Room**:
   - _Pros_: Native C++ SQLite performance and full database encryption.
   - _Cons_: Heavy native dependency requiring complex JNI bridging; OP-SQLite build issues on Expo SDK 58 / React Native 0.88.1 New Architecture.
2. **Retain Monolithic JSON Files**:
   - _Pros_: Simple TypeScript implementation.
   - _Cons_: O(N) memory scaling, no secondary indexing, vulnerable to corruption, non-compliant with engineering standards.
3. **Embedded Relational Storage Engine with Write-Ahead Logging (`DatabaseClient.ts` / `DatabaseSchema.ts`)**:
   - _Pros_: Implements an indexed 8-table relational engine directly in TypeScript/Node/Android with Write-Ahead Logging (`local-database-v1.wal`), atomic commit/rollback boundaries, startup crash recovery (`recoverAndReplayWal`), cascading foreign key deletions, and automatic log retention pruning. Sensitive cryptographic keys remain in Android KeyStore via `expo-secure-store`.
   - _Cons_: Requires disciplined transaction management across repositories.

---

## 4. Decision Outcome

**Selected Option**: **Embedded Relational Storage Engine with Write-Ahead Logging** implemented in `src/engine/storage/DatabaseClient.ts` and `DatabaseSchema.ts`, with multi-tier storage partitioning:

- **8 Normalized Relational Tables**: `schema_migrations`, `sessions`, `conversation_turns`, `messages`, `tool_executions`, `tool_results`, `memory_items`, `session_events`.
- **Write-Ahead Logging**: Sequential transaction journaling (`local-database-v1.wal`) with startup checkpointing and recovery.
- **Multi-Tier Key Management**: Cryptographic keys and permissions in `expo-secure-store` (Android KeyStore backed); UI preferences in debounced JSON (`local-settings-v1.json`).
- **Automated Retention Pruner**: Automatically deletes tool logs older than 7 days, session diagnostics older than 14 days, and strictly 0-day retention for raw audio.

---

## 5. Consequences

### Positive:

- 100% ACID compliance and crash resilience verified across automated tests (`tests/database-storage-engine.test.ts`).
- Instantaneous indexed queries for session history, declarative memories, and tool executions.
- Zero Keystore lock contention on UI preference sliders.

### Negative:

- Required updating legacy specifications that claimed SQLCipher to reflect the embedded WAL relational architecture (AUDIT-DOC-002).

### Neutral:

- `LocalConversationRepository` and `LocalMemoryRepository` maintain dual-synchronization with `DatabaseClient` for backward compatibility.
