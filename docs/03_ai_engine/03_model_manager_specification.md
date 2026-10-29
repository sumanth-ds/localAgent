# Model Manager Specification

**Document ID:** DOC-AI-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Storage & Platform Systems Team  
**Classification:** Model Lifecycle Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Model Platform Group | Model discovery, SHA256 integrity verification, storage layout, and atomic swapping. |

---

## 1. Model Lifecycle & Storage Layout

Models are stored within internal, sandboxed app storage under `/data/user/0/com.localagent/files/models/`.

```text
/data/user/0/com.localagent/files/models/
├── manifest.json                           # Model catalog & local installation registry
├── active_model.link -> qwen2.5-0.5b/       # Symlink to active model directory
├── qwen2.5-0.5b/
│   ├── model.gguf                          # Quantized model weights (SHA-256 verified)
│   ├── config.json                         # Context length, stop tokens, chat template
│   └── checksum.sha256                     # Cryptographic signature
└── smollm2-360m/
    ├── model.gguf
    ├── config.json
    └── checksum.sha256
```
