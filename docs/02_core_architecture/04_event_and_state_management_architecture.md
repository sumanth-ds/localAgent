# Event & State Management Architecture

**Document ID:** DOC-ARCH-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Frontend & State Systems Architect  
**Classification:** Reactive State Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | Zustand  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | State Systems Group | Zustand store architecture, Expo Modules JSI events, and cross-realm synchronization. |

---

## 1. Unified State Topology

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   JAVASCRIPT REALM (HERMES ENGINE)                     │
│                                                                        │
│  ┌───────────────────────┐             ┌────────────────────────────┐  │
│  │ ConversationStore     │             │ VoiceUIStore               │  │
│  │ • Active Session ID   │             │ • Visualizer Amplitude     │  │
│  │ • Message List        │             │ • Orb State (Pulse/Spin)   │  │
│  │ • Streaming Tokens    │             │ • Mic Energy Level         │  │
│  └───────────┬───────────┘             └─────────────▲──────────────┘  │
│              │                                       │                 │
│              ▼                                       │                 │
│  ┌───────────────────────────────────────────────────┴──────────────┐  │
│  │                 Zustand Global State Manager                     │  │
│  └───────────────────────────────────▲──────────────────────────────┘  │
└──────────────────────────────────────┼─────────────────────────────────┘
                                       │ High-Frequency JSI Events
┌──────────────────────────────────────┼─────────────────────────────────┐
│                   KOTLIN NATIVE REALM (EXPO MODULES)                   │
│                                                                        │
│  ┌───────────────────────────────────┴──────────────────────────────┐  │
│  │               Native EventDispatcher (SharedFlow)                │  │
│  │ • onAudioAmplitude(rms: Float)      • onWakeWordDetected()       │  │
│  │ • onSpeechEndpoint()                • onTokenChunk(token: String)│  │
│  │ • onToolExecutionProgress()         • onHardwareThermalWarning() │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```
