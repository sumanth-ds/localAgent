# Local Speech-to-Text (STT) Specification

**Document ID:** DOC-VOICE-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Recognition Systems Engineer  
**Classification:** STT Specification  
**Engines:** Whisper.cpp / Sherpa-ONNX  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Speech Technology Group | Whisper.cpp integration, streaming audio decoding, and Word Error Rate (WER) targets. |

---

## 1. Engine Comparison & Deployment Strategy

| Engine Variant | Weight Size | RAM Footprint | RTF (Real-Time Factor) | Clean WER | Background Noise WER |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Whisper-tiny.en (Q5_1)** | 42 MB | ~110 MB | 0.18 (5.5x faster than real-time)| ~9.2% | ~14.8% |
| **Whisper-base.en (Q5_1)** | 85 MB | ~195 MB | 0.38 (2.6x faster than real-time)| ~6.8% | ~11.1% |
| **Sherpa-ONNX Zipformer**  | 65 MB | ~140 MB | 0.12 (8.3x faster than real-time)| ~8.4% | ~13.5% |
