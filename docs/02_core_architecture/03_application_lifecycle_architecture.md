# Application Lifecycle & Resource Management

**Document ID:** DOC-ARCH-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Systems & Performance Engineer  
**Classification:** Runtime Systems Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Core Team | Application lifecycle states, model warm-up, Doze resilience, and memory reclamation. |

---

## 1. Android OS Lifecycle States

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        LIFECYCLE STATE MACHINE                         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Cold Launch
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 1. COLD INITIALIZATION                                                 │
│    • Validate Keystore & DB  • Check Storage Space  • Load Settings    │
│    • Initialize Audio Record • Model in Unloaded State                 │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ UI Attached
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. FOREGROUND ACTIVE (Full Interactive Mode)                           │
│    • UI rendered at 60fps    • Model mmapped to RAM                    │
│    • Wake-word active        • Continuous speech ready                 │
└───────────────────┬───────────────────────────────▲────────────────────┘
                    │ App Minimized                 │ App Restored
                    ▼                               │
┌───────────────────────────────────────────────────┴────────────────────┐
│ 3. BACKGROUND STANDBY (Foreground Service Active)                      │
│    • Sticky Notification visible   • Partial WakeLock held             │
│    • Audio pipeline in low-power wake-word detection mode              │
│    • LLM weights: mmap retained but CPU threads suspended              │
└───────────────────┬────────────────────────────────────────────────────┘
                    │ System Enters Deep Doze / Low Memory Pressure
                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. RESOURCE CONSERVATION / EVICTION                                    │
│    • `onTrimMemory(TRIM_MEMORY_RUNNING_CRITICAL)` received             │
│    • LLM context cache discarded   • Model weights unmapped            │
│    • Audio pipeline pauses or switches to low-frequency polling        │
└───────────────────┬────────────────────────────────────────────────────┘
                    │ Process Termination
                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 5. TERMINATED (LMK / Swiped Away)                                      │
│    • SQLite WAL checkpointed • Audio hardware released                 │
└────────────────────────────────────────────────────────────────────────┘
```
