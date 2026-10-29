# Voice Performance & Battery Specification

**Document ID:** DOC-VOICE-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Performance & Power Engineering Group  
**Classification:** Performance Benchmark Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Performance & Power Group | Latency budgets, power profiling thresholds, and thermal governor mitigation. |

---

## 1. Strict Latency Budgets (Perceived Latency < 1.2s)

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   TOTAL VOICE TURN LATENCY BUDGET                      │
├──────────────────────┬──────────────────────┬──────────────────────────┤
│ STAGE                │ BUDGET ALLOCATION    │ MEASUREMENT POINT        │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ VAD Endpointing      │ 350 - 450 ms         │ Silence to STT trigger   │
│ Whisper STT Decode   │ 280 - 400 ms         │ Audio array to Text      │
│ Memory Retrieval     │ 25 - 45 ms           │ Hybrid search query      │
│ LLM Time-To-First-Tok│ 250 - 350 ms         │ Prompt submit to Token 1 │
│ TTS First Chunk Synt │ 150 - 220 ms         │ First sentence to Audio  │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ TOTAL PERCEIVED TIME │ 1,055 - 1,465 ms     │ User stops speaking to   │
│                      │                      │ first audible speaker out│
└──────────────────────┴──────────────────────┴──────────────────────────┘
```
