# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_doc(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Generated: {rel_path} ({len(content)} bytes)")

# ==============================================================================
# SECTION 5: ANDROID NATIVE
# ==============================================================================

write_doc("docs/05_android_native/01_kotlin_native_architecture.md", """# Kotlin Native Architecture Specification

**Document ID:** DOC-NAT-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Native Architecture Group  
**Classification:** Native Systems Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | Expo Modules API (Kotlin + C++20 NDK)  
**Target Platform:** Android 11+ (API Level 30+)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Core Team | Formalization of Expo Modules architecture, coroutine threading pools, JNI safety layer, and signal trapping. |

---

## 1. Native Clean Topology via Expo Modules API

The native layer is implemented as modular **Expo Modules** located under `modules/`:
- `modules/expo-local-ai`: Wraps `llama.cpp` and `whisper.cpp` via CMake NDK bindings.
- `modules/expo-voice-service`: Implements `VoiceForegroundService` and `AudioRecord` streaming.
- `modules/expo-agent-tools`: Wraps Android OS system APIs (`AlarmManager`, `CalendarContract`).

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        KOTLIN NATIVE LAYER                             │
├────────────────────────────────────────────────────────────────────────┤
│ 1. EXPO MODULE JSI CONTROLLERS                                         │
│    • ExpoLocalAiModule  • ExpoVoiceServiceModule  • ExpoAgentToolsModule│
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Kotlin Coroutines & Flows
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. DOMAIN MANAGERS & USE CASES                                         │
│    • AudioSessionCoordinator       • AgentSecurityPolicyEngine         │
│    • DeviceToolDispatcher          • ModelLifecycleManager             │
└───────────────────┬───────────────────────────────┬────────────────────┘
                    │                               │
                    ▼                               ▼
┌───────────────────────────────────────┐ ┌──────────────────────────────┐
│ 3. ANDROID OS PLATFORM INTEGRATIONS   │ │ 4. JNI C++ RUNTIME WRAPPERS  │
│    • AudioRecord / AudioTrack         │ │ • LlamaJniBridge (llama.cpp) │
│    • ForegroundService / WakeLocks    │ │ • WhisperJniBridge (Whisper) │
│    • System Providers (Calendar/Alarm)│ │ • SileroVadJniBridge (VAD)   │
│    • Android Keystore & Room DB       │ │ • PiperTtsJniBridge (Piper)  │
└───────────────────────────────────────┘ └──────────────────────────────┘
```

---

## 2. Dedicated Threading Pools & Coroutines

```kotlin
object AgentDispatchers {
    val Inference = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "agent-inference-thread").apply {
            priority = Thread.NORM_PRIORITY + 2
        }
    }.asCoroutineDispatcher()

    val AudioCapture = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "agent-audio-record-thread").apply {
            priority = Thread.MAX_PRIORITY
        }
    }.asCoroutineDispatcher()

    val IO = Dispatchers.IO
}
```
""")

write_doc("docs/05_android_native/02_android_service_architecture.md", """# Android Service Architecture Specification

**Document ID:** DOC-NAT-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Platform Engineering Group  
**Classification:** Core Service Specification  
**Framework:** Expo SDK 58 | Expo Config Plugin (`withVoiceAgentService`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Platform Group | Foreground service lifecycle, sticky notification design, and Expo Config Plugin injection. |

---

## 1. Foreground Service Implementation

```kotlin
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001
        const val ACTION_STOP_LISTENING = "com.localagent.action.STOP_LISTENING"
        const val ACTION_MUTE_MIC = "com.localagent.action.MUTE_MIC"
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = buildPersistentNotification()
        startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
        return START_STICKY
    }
}
```

---

## 2. Expo Config Plugin Manifest Injection (`plugins/withVoiceAgentService.js`)

```javascript
const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withVoiceAgentService(config) {
  return withAndroidManifest(config, async (config) => {
    const mainApplication = config.modResults.manifest.application[0];
    mainApplication.service = mainApplication.service || [];
    mainApplication.service.push({
      $: {
        'android:name': 'com.localagent.voice.VoiceForegroundService',
        'android:foregroundServiceType': 'microphone',
        'android:exported': 'false',
      },
    });
    return config;
  });
};
```
""")

write_doc("docs/05_android_native/03_permission_architecture.md", """# Android Permission Architecture

**Document ID:** DOC-NAT-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Security & Permissions Team  
**Classification:** Permission Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Security & Permissions Group | Runtime permission policies, graceful degradation matrix, and just-in-time explanation flows. |

---

## 1. Permission Matrix & Graceful Degradation

| Android Permission | Justification | Minimum API | Consequence if Denied by User |
| :--- | :--- | :--- | :--- |
| `RECORD_AUDIO` | Required for wake-word and voice transcription | API 21 | Voice loop disabled; app defaults to text-only chat UI. |
| `POST_NOTIFICATIONS` | Required for persistent foreground service | API 33 | Background wake-word disabled; voice works only in foreground. |
| `SCHEDULE_EXACT_ALARM`| Required to set precise alarms via voice | API 31 | Alarms default to inexact alarms or prompt system Clock app. |
| `READ_CALENDAR` / `WRITE_CALENDAR` | Required for calendar management tools | API 21 | Calendar tools disabled; AI informs user that permission is needed. |
| `READ_CONTACTS` | Required to look up contact phone numbers/names | API 21 | Contact lookup tool disabled. |
""")

write_doc("docs/05_android_native/04_background_execution_architecture.md", """# Background Execution Architecture

**Document ID:** DOC-NAT-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Power & Background Systems Lead  
**Classification:** Systems Architecture Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Background Systems Group | OEM killer mitigation, Doze mode handling, and WorkManager task scheduling. |

---

## 1. Handling Aggressive OEM Battery Killers
1. **Battery Optimization Exemption:** Prompt the user to grant `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.
2. **Auto-Start Configuration Guide:** Provide tailored UI guides directing users to OEM auto-start managers.
3. **Periodic Health Check Watchdog:** Scheduled via Android `WorkManager` every 15 minutes.
""")

write_doc("docs/05_android_native/05_device_capability_detection.md", """# Device Capability Detection Specification

**Document ID:** DOC-NAT-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Mobile Hardware Qualification Team  
**Classification:** Hardware Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Hardware Qualification Group | Automatic device tier classification algorithm, SoC profiling, and runtime resource gating. |

---

## 1. Hardware Tier Classification Engine

```kotlin
enum class HardwareTier {
    LOW_TIER,    // < 4GB RAM, or Quad-Core Cortex-A53/A55
    MID_TIER,    // 4GB - 7GB RAM, Octa-Core with Big cores (e.g. SD 778G, Dimensity 8020)
    HIGH_TIER    // >= 8GB RAM, Flagship SoC (e.g. SD 8 Gen 2/3, Dimensity 9300, Tensor G3)
}
```
""")

write_doc("docs/05_android_native/06_android_tool_integration.md", """# Android Tool Integration & OS API Wrappers

**Document ID:** DOC-NAT-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Integration & Android APIs Lead  
**Classification:** Tool Bridge Specification  
**Framework:** Expo SDK 58 | `expo-agent-tools` Module  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Native Integration Group | Wrappers for AlarmManager, CalendarContract, CameraManager, and Settings via Expo Modules API. |

---

## 1. Native Tool Execution Registry

```kotlin
abstract class AndroidToolProvider(val toolName: String, val securityTier: SecurityTier) {
    abstract fun validateParams(paramsJson: String): Boolean
    abstract suspend fun execute(context: Context, paramsJson: String): ToolResult
}
```
""")

# ==============================================================================
# SECTION 6: DATA
# ==============================================================================

write_doc("docs/06_data/01_database_design.md", """# Database Design & Relational Schema Specification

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
""")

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
""")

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
  id: string;
  factText: string;
  category: MemoryCategory;
  confidence: number;
  embedding: Float32Array | null;
  accessCount: number;
  createdAt: number;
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
""")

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
```
""")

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
1. **Magic Bytes:** Must match `0x46554747` (`"GGUF"` in little-endian).
2. **Version:** GGUF version 3.
3. **Architecture:** Must match `qwen2`, `llama`, or `smollm`.
4. **Integrity:** SHA-256 hash verified before active symlink assignment.
""")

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
- **Encryption Scheme:** AES-256-GCM with 96-bit random IV and 128-bit authentication tag.
- **Key Derivation:** Argon2id or PBKDF2WithHmacSHA256 (100,000 iterations).
""")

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
1. **Key Destruction:** Master database key permanently revoked via `KeyStore.deleteEntry()`.
2. **File Zeroing:** SQLite database files overwritten with pseudorandom bytes.
3. **Cache Invalidation:** Volatile RAM audio and model buffers zeroed and released.
""")

print("Sections 5 & 6 written successfully.")
