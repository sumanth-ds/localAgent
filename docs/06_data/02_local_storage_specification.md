# Local Storage Specification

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
