# Database Design & Relational Schema Specification

**Document ID:** DOC-DATA-001  
**Version:** 1.1.0  
**Status:** Approved / Engineering Reality Reconciled  
**Date:** 2026-11-18  
**Author:** Database Architect & Data Systems Lead  
**Classification:** Core Data Specification  
**Database Engine:** Embedded Relational Storage Engine with Write-Ahead Logging (WAL) (`DatabaseClient.ts` / `DatabaseSchema.ts`)  
**Reference ADR:** [ADR-002](../02_core_architecture/adrs/ADR-002_embedded_relational_storage_with_wal.md)

---

## Document Revision History

| Version | Date       | Author                | Summary of Changes                                                                                                                                                                                                                                                                |
| :------ | :--------- | :-------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0.0   | 2026-10-29 | Data Systems Group    | Initial design for SQLite / SQLCipher relational schema.                                                                                                                                                                                                                          |
| 1.1.0   | 2026-11-18 | Database Systems Lead | Reconciled codebase reality: documented active 8-table relational engine in `DatabaseClient.ts` with Write-Ahead Logging (`local-database-v1.wal`), atomic transactions, cascading foreign keys, multi-tier Keystore encryption, and automated retention pruning (AUDIT-DOC-002). |

---

## 1. Engine Configuration & WAL Architecture (AUDIT-DOC-002 Reconciled)

The application implements an **Embedded Relational Storage Engine with Write-Ahead Logging** in `src/engine/storage/DatabaseClient.ts`:

- **Write-Ahead Logging (`local-database-v1.wal`)**: All transaction mutations are sequentially journaled prior to applying them to the authoritative database snapshot.
- **ACID Transaction Boundaries**: Full `beginTransaction()`, `commitTransaction()`, and `rollbackTransaction()` support ensuring atomic operations and crash consistency.
- **Crash Recovery (`recoverAndReplayWal`)**: During app initialization, the database scans the WAL journal, safely replays uncheckpointed committed transactions, rolls back uncommitted stages, and truncates the WAL.
- **Multi-Tier Key Management**: Master keys and runtime security permissions reside securely in `expo-secure-store` (Android KeyStore hardware-backed). General UI settings use debounced local JSON (`local-settings-v1.json`) to prevent Keystore lock contention.
- **Zero-Day Raw Audio Retention**: Explicit architectural rule that 0 bytes of raw PCM or WAV audio are stored on disk. Audio streams reside only in transient RAM buffers during active turns.
- **Automated Retention Pruner**: Automatically purges tool execution records older than 7 days and diagnostic telemetry older than 14 days.

---

## 2. Production 8-Table Relational Schema

```sql
-- 1. Schema Migrations Table
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER NOT NULL,
    description TEXT NOT NULL
);

-- 2. Sessions Table
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    status TEXT NOT NULL,
    title TEXT,
    metadata_json TEXT
);

-- 3. Conversation Turns Table
CREATE TABLE IF NOT EXISTS conversation_turns (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    turn_index INTEGER NOT NULL,
    user_query TEXT,
    assistant_response TEXT,
    latency_ms INTEGER,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- 4. Messages Table
CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    turn_id TEXT NOT NULL,
    role TEXT CHECK(role IN ('user', 'assistant', 'system', 'tool')) NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY(turn_id) REFERENCES conversation_turns(id) ON DELETE CASCADE
);

-- 5. Tool Executions Table
CREATE TABLE IF NOT EXISTS tool_executions (
    id TEXT PRIMARY KEY,
    turn_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    parameters_json TEXT NOT NULL,
    status TEXT CHECK(status IN ('pending', 'approved', 'rejected', 'success', 'failed')) NOT NULL,
    security_tier INTEGER NOT NULL,
    started_at INTEGER NOT NULL,
    completed_at INTEGER,
    FOREIGN KEY(turn_id) REFERENCES conversation_turns(id) ON DELETE CASCADE
);

-- 6. Tool Results Table
CREATE TABLE IF NOT EXISTS tool_results (
    id TEXT PRIMARY KEY,
    execution_id TEXT NOT NULL,
    result_json TEXT NOT NULL,
    is_error INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY(execution_id) REFERENCES tool_executions(id) ON DELETE CASCADE
);

-- 7. Memory Items Table (Private Declarative Vault)
CREATE TABLE IF NOT EXISTS memory_items (
    id TEXT PRIMARY KEY,
    fact_text TEXT NOT NULL,
    category TEXT NOT NULL,
    confidence REAL NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_accessed_at INTEGER NOT NULL
);

-- 8. Session Events Table (Diagnostic Telemetry)
CREATE TABLE IF NOT EXISTS session_events (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    timestamp INTEGER NOT NULL
);
```

---

## 3. Storage Verification & Test Coverage

All table creations, constraints, foreign key cascades, WAL transactions, and automated retention pruning are verified offline by `tests/database-storage-engine.test.ts` and `tests/audit-reliability-matrix.test.ts`.
