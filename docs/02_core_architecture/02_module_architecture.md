# Module Architecture & Component Decomposition

**Document ID:** DOC-ARCH-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Lead Software Architect  
**Classification:** Modular Design Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | Expo Modules API  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Modular Architecture Group | Component decomposition, Expo Modules API packaging, and Config Plugin architecture. |

---

## 1. Monorepo Package Structure with Expo Modules

```text
android-private-agent/
├── apps/
│   └── mobile/                       # Expo SDK 58 Application
│       ├── app.json                  # Expo configuration with custom plugins
│       ├── plugins/                  # Expo Config Plugins
│       │   ├── withVoiceAgentService.js # Injects Foreground Service & Permissions
│       │   └── withLlamaCpp.js       # Injects CMake NDK build rules
│       ├── src/
│       │   ├── presentation/         # React Native Fabric Screens & Components
│       │   ├── state/                # Zustand Global State Stores
│       │   └── adapters/             # Expo Go Simulation vs Native Dev Adapters
├── modules/                          # Custom Expo Modules (Expo Modules API)
│   ├── expo-local-ai/                # C++ JSI Bindings for llama.cpp & Whisper
│   │   ├── android/                  # CMakeLists.txt & Kotlin Expo Module class
│   │   └── src/                      # TypeScript definitions & JSI wrappers
│   ├── expo-voice-service/           # Kotlin Foreground Service & AudioRecord
│   └── expo-agent-tools/             # Native Android OS Tool Wrappers
└── packages/
    ├── orchestrator/                 # TypeScript Agent Logic & ReAct Loop
    ├── schema/                       # Shared JSON Schemas & Zod Validators
    └── memory/                       # Memory Extraction & Retrieval Engine
```

---

## 2. Component Dependency Graph

```mermaid
graph TD
    UI[apps/mobile: Presentation] --> State[apps/mobile: State Stores]
    State --> Orch[packages/orchestrator]
    Orch --> Schema[packages/schema]
    Orch --> Mem[packages/memory]
    
    Orch --> ExpoAI[modules/expo-local-ai]
    Orch --> ExpoVoice[modules/expo-voice-service]
    Orch --> ExpoTools[modules/expo-agent-tools]
    
    ExpoAI -.-> NDK_LLM[C++ llama.cpp]
    ExpoAI -.-> NDK_STT[C++ Whisper.cpp]
    ExpoVoice -.-> NDK_VAD[C++ Silero-VAD]
    ExpoVoice -.-> AndroidAudio[Android AudioRecord / Service]
    ExpoTools -.-> AndroidAPIs[Android System APIs]
```
