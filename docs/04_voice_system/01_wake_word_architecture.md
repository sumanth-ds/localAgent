# Wake-Word Architecture & Keyword Spotting Specification

**Document ID:** DOC-VOICE-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Audio DSP & Keyword Spotting Engineer  
**Classification:** Voice Systems Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-voice-service` Module  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio Systems Group | Formal specification of low-power continuous keyword spotting, circular buffering, and Android power compliance. |

---

## 1. High-Level Keyword Spotting Pipeline

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   CONTINUOUS WAKE-WORD PIPELINE                        │
├────────────────────────────────────────────────────────────────────────┤
│ 1. Android AudioRecord (16kHz, 16-bit Mono PCM, 80ms chunks)           │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ 1,280 samples / chunk
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. Circular Audio Ring Buffer (Holds rolling 2.5 seconds of audio)     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Sliding Spectrogram Window
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 3. Mel-Spectrogram Feature Extractor (32 Mel bands, 10ms frame step)   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Feature Tensors
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. Keyword Spotter Model (openWakeWord / Porcupine ONNX)               │
│    • Classification Threshold: Probability > 0.72                      │
│    • Refractory Lockout: 1,500ms following detection                   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Wake Event Triggered
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 5. Trigger Transition: Fire Haptic, Emit Chime, Route Ring Buffer to STT│
└────────────────────────────────────────────────────────────────────────┘
```
