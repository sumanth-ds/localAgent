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
# SECTION 6: DATA
# ==============================================================================

# 6.1 Database Design
write_doc("docs/06_data/01_database_design.md", """# Database Design & Relational Schema Specification

**Document ID:** DOC-DATA-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Database Architect & Data Systems Lead  
**Classification:** Core Data Specification  
**Database Engine:** SQLite 3.45+ / SQLCipher via OP-SQLite (React Native) & Room (Android)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Data Systems Group | Complete SQLite relational schema DDL, indexing, pragmas, and foreign key cascades. |

---

## 1. Engine Configuration & Pragmas

To guarantee ACID compliance, corruption resistance, and sub-10ms query execution on flash storage, SQLite is initialized with the following pragmas:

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
-- 1. Conversation Sessions
CREATE TABLE IF NOT EXISTS conversation_sessions (
    id TEXT PRIMARY KEY,                 -- UUIDv4
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,         -- Unix epoch milliseconds
    updated_at INTEGER NOT NULL,
    total_turns INTEGER DEFAULT 0,
    is_archived INTEGER DEFAULT 0        -- 0 = Active, 1 = Archived
);

-- 2. Conversational Messages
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

-- 3. Tool Execution Logs
CREATE TABLE IF NOT EXISTS tool_invocations (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    parameters_json TEXT NOT NULL,
    execution_result_json TEXT,
    status TEXT CHECK(status IN ('pending', 'approved', 'rejected', 'success', 'failed')) NOT NULL,
    security_tier INTEGER NOT NULL,      -- 1 = Safe, 2 = Reversible, 3 = Critical
    executed_at INTEGER NOT NULL,
    FOREIGN KEY(message_id) REFERENCES messages(id) ON DELETE CASCADE
);

-- 4. Long-Term Semantic Memories
CREATE TABLE IF NOT EXISTS semantic_memories (
    id TEXT PRIMARY KEY,
    fact_text TEXT NOT NULL,
    category TEXT NOT NULL,              -- e.g. 'preference', 'entity', 'credential', 'work'
    confidence REAL NOT NULL,            -- 0.0 to 1.0
    embedding_blob BLOB,                 -- 384-dimensional float vector (all-MiniLM-L6-v2)
    access_count INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_accessed_at INTEGER NOT NULL
);

-- 5. Full-Text Search Virtual Table for Fast Keyword Memory Retrieval
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
    fact_text,
    category,
    content='semantic_memories',
    content_rowid='rowid'
);

-- 6. Privacy & Security Audit Log
CREATE TABLE IF NOT EXISTS privacy_audit_logs (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,            -- 'MIC_ACCESS', 'TOOL_EXEC', 'MEMORY_QUERY', 'NETWORK_CHECK'
    details TEXT NOT NULL,
    bytes_transmitted INTEGER DEFAULT 0,
    timestamp INTEGER NOT NULL
);
```

---

## 3. Database Indexing Strategy
```sql
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_memories_cat ON semantic_memories(category, confidence DESC);
CREATE INDEX IF NOT EXISTS idx_audit_time ON privacy_audit_logs(timestamp DESC);
```
""")

# 6.2 Local Storage Specification
write_doc("docs/06_data/02_local_storage_specification.md", """# Local Storage Specification

**Document ID:** DOC-DATA-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Storage Engineer  
**Classification:** Storage Systems Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Storage Systems Group | Sandboxed directory layout, storage quota allocations, and automatic cache eviction. |

---

## 1. Directory Tree & Partitioning

All application data resides inside internal sandboxed storage:

```text
/data/user/0/com.localagent/
├── databases/
│   ├── agent_core.db                        # Primary encrypted SQLite database
│   ├── agent_core.db-wal                    # Write-Ahead Log
│   └── agent_core.db-shm                    # Shared memory index
├── shared_prefs/
│   └── secure_prefs.xml                     # Master keys (wrapped via Android KeyStore)
├── files/
│   ├── models/                              # GGUF & ONNX models (~600MB - 2GB)
│   ├── audio_prompts/                       # Audio chimes (WAV/OGG)
│   └── exports/                             # Temporary user backup archives
└── cache/
    ├── whisper_temp/                        # Volatile audio slice buffers
    └── tts_cache/                           # Synthesized audio buffers (evicted FIFO)
```

---

## 2. Storage Quota Allocations
- **Core Database:** Max 250 MB (stores ~100,000 conversational turns).
- **Model Storage:** Max 3.5 GB (stores up to 3 downloaded model architectures).
- **Cache Directory:** Hard ceiling of 150 MB. Automatically purged on low device storage alerts (`ACTION_DEVICE_STORAGE_LOW`).
""")

# 6.3 Memory Data Model
write_doc("docs/06_data/03_memory_data_model.md", """# Memory Data Model & Embedding Representation

**Document ID:** DOC-DATA-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Information Systems Lead  
**Classification:** Data Modeling Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Data Systems Group | Memory TypeScript models, category taxonomies, and vector serialization formats. |

---

## 1. TypeScript Memory Entity Definitions

```typescript
export interface MemoryRecord {
  id: string;                     // UUIDv4
  factText: string;               // e.g. "User prefers dark mode and concise answers"
  category: MemoryCategory;
  confidence: number;             // 0.0 - 1.0
  embedding: Float32Array | null; // 384-dimensional vector (1,536 bytes)
  accessCount: number;
  createdAt: number;              // Timestamp ms
  updatedAt: number;
  lastAccessedAt: number;
}

export type MemoryCategory = 
  | 'user_preference'
  | 'personal_fact'
  | 'contact_note'
  | 'work_task'
  | 'confidential_credential'
  | 'general_context';
```

---

## 2. Vector Serialization & Binary Encoding
- Embeddings are generated using `all-MiniLM-L6-v2` producing a 384-dimension `Float32Array`.
- The array is serialized to binary `BLOB` using IEEE 754 32-bit floating point representation ($384 \\\\times 4 = 1,536\\\\text{ bytes}$).
- Fast cosine distance calculation is executed in native C++ via NEON dot-product SIMD instructions across candidate blobs.
""")

# 6.4 Conversation Data Model
write_doc("docs/06_data/04_conversation_data_model.md", """# Conversation Data Model

**Document ID:** DOC-DATA-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Frontend & Data Architecture Team  
**Classification:** Data Modeling Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Frontend Architecture Group | Chat session models, message turn schemas, tool payloads, and performance instrumentation. |

---

## 1. Chat Session & Message Schemas

```typescript
export interface ConversationSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  totalTurns: number;
  isArchived: boolean;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  createdAt: number;
  metadata?: {
    tokensConsumed?: number;
    latencyMs?: number;
    sttConfidence?: number;
    toolCallId?: string;
  };
}

export interface ToolInvocationRecord {
  id: string;
  messageId: string;
  toolName: string;
  parameters: Record<string, unknown>;
  executionResult?: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'success' | 'failed';
  securityTier: 1 | 2 | 3;
  executedAt: number;
}
```
""")

# 6.5 Model Storage Specification
write_doc("docs/06_data/05_model_storage_specification.md", """# Model Storage & Integrity Specification

**Document ID:** DOC-DATA-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Model Operations & Security Engineer  
**Classification:** Model File Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Model Operations Group | GGUF container validation, cryptographic checksums, atomic file swaps, and corruption isolation. |

---

## 1. GGUF Container Validation & Header Verification
Before any downloaded model is registered into the active catalog, the native layer inspects the binary header:
1. **Magic Bytes:** Must match `0x46554747` (`"GGUF"` in little-endian).
2. **Version:** Must be GGUF version 3.
3. **Architecture Match:** Validates that `general.architecture` matches `qwen2`, `llama`, or `smollm`.
4. **Context Length Bounds:** Validates that `llama.context_length` $\\\\le 32768$.

---

## 2. Integrity Verification
A background streaming SHA-256 worker validates the file against the certified registry hash:
```kotlin
fun verifyModelSha256(file: File, expectedHash: String): Boolean {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buffer = ByteArray(65536)
        var bytesRead: Int
        while (input.read(buffer).also { bytesRead = it } != -1) {
            digest.update(buffer, 0, bytesRead)
        }
    }
    val calculated = digest.digest().joinToString("") { "%02x".format(it) }
    return calculated.equals(expectedHash, ignoreCase = true)
}
```
""")

# 6.6 Backup & Recovery Specification
write_doc("docs/06_data/06_backup_and_recovery_specification.md", """# Backup & Disaster Recovery Specification

**Document ID:** DOC-DATA-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Data Reliability & Security Group  
**Classification:** Operational Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Reliability Group | AES-256-GCM encrypted backup bundles, PBKDF2 key derivation, and corruption recovery. |

---

## 1. Encrypted Local Backup Specification
- Users can export all memories, conversations, and custom settings to a standalone `.agentbackup` file.
- **Encryption Scheme:** AES-256-GCM with a 96-bit random initialization vector (IV) and 128-bit authentication tag.
- **Key Derivation:** Argon2id or PBKDF2WithHmacSHA256 (100,000 iterations) derived from a user-supplied passphrase.

---

## 2. Disaster Recovery Protocol
1. **Corruption Detection:** If SQLite returns `SQLITE_CORRUPT` upon startup:
   - The application does not crash.
   - It attempts recovery via `sqlite3_recover` into a clean database.
   - If salvage fails, it loads the most recent valid checkpoint and alerts the user.
""")

# 6.7 Data Export & Deletion Specification
write_doc("docs/06_data/07_data_export_and_deletion_specification.md", """# Data Export & Complete Deletion Specification

**Document ID:** DOC-DATA-007  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Privacy & Compliance Lead  
**Classification:** Privacy Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Compliance & Privacy Group | Single-click cryptographic shredding, JSON/Markdown data export, and zero-residual guarantees. |

---

## 1. Cryptographic Erasure & Single-Click Shredding

When the user taps **"Delete All Data"** in the Privacy Dashboard:
1. **Key Destruction:** The database master encryption key stored in the Android KeyStore is revoked and permanently destroyed via `KeyStore.deleteEntry()`. Even if physical flash memory is later analyzed via forensic chip-off tools, previous ciphertext is mathematically unrecoverable.
2. **File Zeroing:** All SQLite files (`.db`, `-wal`, `-shm`) and cached models are overwritten with pseudorandom bytes before calling `file.delete()`.
3. **Cache Invalidation:** All audio buffers and RAM allocations are zeroed and released.

---

## 2. Data Portability & Export Formats
Users can export their complete data archive at any time in two open formats:
1. **Structured JSON:** Complete schema dump of all sessions, messages, and memories.
2. **Human-Readable Markdown:** Formatted diary containing all conversations and notes for personal archiving in Obsidian or Notion.
""")

print("Section 6 generated successfully.")
