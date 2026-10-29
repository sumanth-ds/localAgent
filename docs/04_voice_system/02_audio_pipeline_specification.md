# Audio Pipeline Specification

**Document ID:** DOC-VOICE-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Digital Signal Processing (DSP) Team  
**Classification:** Audio Subsystem Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio DSP Group | AudioRecord configuration, acoustic front-end (AEC, AGC, NS), and Silero-VAD integration. |

---

## 1. Acoustic Front-End Architecture

```text
Microphone
    ↓
Android AudioRecord (VOICE_RECOGNITION audio source)
    ↓
Android AcousticEchoCanceler (AEC) & NoiseSuppressor (NS)
    ↓
16kHz, 16-bit Mono Linear PCM Stream
    ↓
Silero-VAD Engine (Voice Activity Detection)
    ├── Speech Start Detected: Begin Recording Utterance
    └── Speech Silence (End-point > 450ms): Close Utterance & Dispatch to STT
```
