# Database Design & Relational Schema Specification

**Document ID:** DOC-DATA-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Database Architect & Data Systems Lead  
**Classification:** Core Data Specification  
**Database Engine:** SQLite 3.45+ / SQLCipher via OP-SQLite / Room  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Data Systems Group | Complete SQLite relational schema DDL, indexing, pragmas, and foreign key cascades. |

---

## 1. Engine Configuration & Pragmas

```sql
PRAGMA journal_mode = WAL;               -- Write-Ahead Logging for concurrent read/write
PRAGMA synchronous = NORMAL;             -- Balances flash longevity with power-loss safety
PRAGMA foreign_keys = ON;                -- Strict foreign key constraint enforcement
PRAGMA temp_store = MEMORY;              -- Keep temp tables in RAM
PRAGMA cache_size = -64000;              -- 64 MB page cache in memory
PRAGMA mmap_size = 268435456;            -- 256 MB memory-mapped I/O
```

---

## 2. Complete Relational Schema DDL

```sql
CREATE TABLE IF NOT EXISTS conversation_sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    total_turns INTEGER DEFAULT 0,
    is_archived INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT CHECK(role IN ('user', 'assistant', 'system', 'tool')) NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    tokens_consumed INTEGER DEFAULT 0,
    latency_ms INTEGER DEFAULT 0,
    FOREIGN KEY(session_id) REFERENCES conversation_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tool_invocations (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    parameters_json TEXT NOT NULL,
    execution_result_json TEXT,
    status TEXT CHECK(status IN ('pending', 'approved', 'rejected', 'success', 'failed')) NOT NULL,
    security_tier INTEGER NOT NULL,
    executed_at INTEGER NOT NULL,
    FOREIGN KEY(message_id) REFERENCES messages(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS semantic_memories (
    id TEXT PRIMARY KEY,
    fact_text TEXT NOT NULL,
    category TEXT NOT NULL,
    confidence REAL NOT NULL,
    embedding_blob BLOB,
    access_count INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_accessed_at INTEGER NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
    fact_text,
    category,
    content='semantic_memories',
    content_rowid='rowid'
);

CREATE TABLE IF NOT EXISTS privacy_audit_logs (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    details TEXT NOT NULL,
    bytes_transmitted INTEGER DEFAULT 0,
    timestamp INTEGER NOT NULL
);
```
