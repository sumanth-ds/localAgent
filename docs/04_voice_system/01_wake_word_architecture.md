# Wake-Word Architecture & Keyword Spotting Specification

**Document ID:** DOC-VOICE-001  
**Version:** 1.1.0  
**Status:** In Progress / Background Stubbed (In-Session Active)  
**Date:** 2026-11-18  
**Author:** Audio DSP & Keyword Spotting Engineer  
**Classification:** Voice Systems Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-voice-service` Module  
**Reference ADR:** [ADR-004](../02_core_architecture/adrs/ADR-004_deterministic_routing_and_hitl_action_cards.md)

---

## Document Revision History

| Version | Date       | Author              | Summary of Changes                                                                                                                                                                                    |
| :------ | :--------- | :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0.0   | 2026-10-29 | Audio Systems Group | Formal specification of low-power continuous keyword spotting, circular buffering, and Android power compliance.                                                                                      |
| 1.1.0   | 2026-11-18 | Audio Systems Lead  | Documented codebase reality: background always-on wake-word is temporarily disabled (`VoiceForegroundService.kt`) pending acoustic model recalibration; in-session activation active. (AUDIT-DOC-004) |

---

## Implementation Reality Notice (AUDIT-DOC-004 Reconciled)

> [!NOTE]
> **Always-On Background Wake-Word Status**:
> In the current codebase implementation (`modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/VoiceForegroundService.kt`), background wake-word listening is temporarily disabled:
>
> ```kotlin
> fun isWakeDetectionRunning(): Boolean = false
> ```
>
> Continuous 24/7 background audio capture is suspended pending acoustic model recalibration and battery drain optimization on Android 14/15 power saver states.
>
> **Current Active Pipeline**:
>
> - **In-Session Voice Interaction**: Active and fully operational. When the user opens the application or taps the Voice Orb, the foreground service immediately activates `AudioRecord` (16kHz 16-bit Mono PCM), streaming audio directly into Sherpa-ONNX streaming Zipformer with sub-second turnaround.
> - **Manual Activation & Push-to-Talk**: Fully operational via UI touch and headset button hooks.

---

## 1. High-Level Keyword Spotting Pipeline (Target Architecture)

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

---

## 2. Low-Power Power Compliance

When continuous background wake-word listening is re-enabled:

1. **Partial Wake Lock Management**: Wake locks must only be held during active chunk inference ($\le 12\text{ ms}$ per 80ms chunk), not continuously.
2. **Duty Cycle**: Mel-spectrogram extraction duty cycle must remain below 15% CPU load on low-power cores.
3. **Battery Saver Mode**: The foreground service must immediately pause wake-word detection when the device enters Android OS Power Saver or Battery $< 15\%$.
