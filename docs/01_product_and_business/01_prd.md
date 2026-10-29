# Product Requirements Document (PRD)

**Document ID:** DOC-PROD-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Architecture & Systems Engineering Team  
**Classification:** Confidential - Product & Engineering Specification  
**Target Platform:** Android 11+ (API Level 30+)  
**App Framework:** Expo SDK 58 (`expo@58.0.5`) | React Native 0.76+ (New Architecture / Hermes)  
**Native Engine:** Kotlin 1.9+ | Android NDK C++20 | Expo Modules API  
**Target Runtime:** Expo Development Build (`expo-dev-client`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | Formalized baseline PRD with Expo SDK 58 (`expo@58.0.5`), Expo Development Build architecture, and Expo Go v58.0.5 compatibility guidelines. |

---

## 1. Executive Summary

The **Local Private AI Voice Agent** is a privacy-first, offline-first personal assistant built for Android using **Expo SDK 58** (`expo@58.0.5`) and **Expo Development Build (`expo-dev-client`)**. Unlike conventional AI assistants that stream raw voice audio and conversational payloads to centralized data centers, this application executes every stage of the intelligence loop directly on the physical mobile device:

$$\text{WAKE} \longrightarrow \text{LISTEN} \longrightarrow \text{TRANSCRIBE} \longrightarrow \text{UNDERSTAND} \longrightarrow \text{RECALL} \longrightarrow \text{REASON} \longrightarrow \text{ACT} \longrightarrow \text{SPEAK}$$

The core product promise is uncompromising data sovereignty: **Your thoughts, spoken words, personal memories, and device data never leave your physical hardware.**

---

## 2. Product Vision & Expo Runtime Architecture

### 2.1 Vision
Deliver an intelligent personal companion that provides state-of-the-art conversational assistance, semantic memory recall, and device automation without requiring an active internet connection or transmitting telemetry to cloud infrastructure.

### 2.2 Expo Runtime Dual-Mode Architecture: Expo Development Build vs Expo Go

A critical architectural distinction governs the deployment and runtime environment of the application:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   EXPO SDK 58 RUNTIME ENVIRONMENT                      │
├───────────────────────────────────┬────────────────────────────────────┤
│ EXPO DEVELOPMENT BUILD (PROD)     │ EXPO GO CLIENT v58.0.5 (DEV MOCK)  │
│ `expo-dev-client` / Custom NDK    │ Sandbox Client / Pre-compiled      │
├───────────────────────────────────┼────────────────────────────────────┤
│ • Full on-device C++ llama.cpp    │ • UI/UX prototyping & layout design│
│ • Full on-device Whisper.cpp STT  │ • State machine & navigation test  │
│ • Low-level AudioRecord & VAD     │ • Mocked AI & STT responses        │
│ • Android Foreground Service      │ • Optional BYOK / FastAPI testing  │
│ • Encrypted SQLCipher database    │ • Displays 'Simulation Mode' banner│
│ • Native Android OS Tool execution│ • CANNOT run custom C++ NDK code   │
└───────────────────────────────────┴────────────────────────────────────┘
```

1. **Expo Development Build (`expo-dev-client`) — Certified Production Runtime:**
   Because running local LLMs (`llama.cpp`), local STT (`whisper.cpp`), local VAD (`silero-vad`), and continuous microphone foreground services requires custom native C++ libraries compiled with Android NDK and Android OS-level service declarations, **Expo Development Build** is the mandatory, certified runtime for the fully functional product.
2. **Expo Go Client (v58.0.5) — UI Simulation & Rapid Prototyping:**
   Expo Go does not permit arbitrary native C++ shared libraries or custom foreground microphone services. When opened in Expo Go v58.0.5, the application automatically detects `Constants.appOwnership === AppOwnership.Expo` and engages **Mock Simulation Mode**, enabling designers and frontend engineers to test screens, animations, and state stores without compiling native C++ binaries.

---

## 3. Product Goals & Success Metrics

### 3.1 Primary Goals
- Provide an end-to-end voice loop on Android with sub-second Time-To-First-Token (TTFT) and sub-2.5-second total perceived voice latency on mid-tier hardware (Snapdragon 778G / 6GB RAM).
- Implement persistent, local semantic memory store allowing users to query, edit, and purge personal context.
- Support safe local tool execution (calendar, alarms, contacts, notes, device settings) using strict parameter validation and a 3-tier security confirmation model.
- Leverage Expo SDK 58 Config Plugins (`withVoiceAgent`, `withLlamaCpp`) for clean native project configuration.

### 3.2 Success Metrics (KPIs)
- **Zero Cloud Leakage:** 0 bytes of conversational or voice payload transmitted outside localhost across all network tests.
- **Latency Performance:**
  - Wake-word trigger to active microphone capture: $\le 120\text{ ms}$.
  - Speech-To-Text (STT) 3-second utterance transcription: $\le 450\text{ ms}$.
  - LLM Time-To-First-Token (0.5B Q4_K_M): $\le 350\text{ ms}$.
  - LLM Generation Speed: $\ge 20\text{ tokens/sec}$ on mid-tier SoC.
  - Text-To-Speech (TTS) audio start: $\le 200\text{ ms}$ from first sentence completion.
- **Resource Footprint:**
  - Background standby RAM: $\le 90\text{ MB}$.
  - Active conversation RAM: $\le 1.8\text{ GB}$ (including model weights).
  - Battery consumption: $\le 1.2\%\text{ per hour}$ in continuous wake-word listening mode; $\le 4.5\%\text{ per 30 minutes}$ of continuous voice dialogue.
- **Tool Execution Accuracy:** $\ge 96\%$ valid JSON parameter generation on standard eval benchmarks.

---

## 4. Scope & Feature Boundaries

### 4.1 In-Scope (MVP)
- Expo SDK 58 application configured with `expo-dev-client`.
- Custom Expo Modules (`expo-local-ai`, `expo-voice-service`, `expo-agent-tools`) written in Kotlin and C++20.
- On-device LLM inference supporting Qwen2.5-0.5B-Instruct, SmolLM2-360M, and Llama-3.2-1B quantized in Q4_K_M / Q4_0.
- On-device speech recognition via Whisper.cpp (whisper-tiny.en) and Sherpa-ONNX.
- On-device voice synthesis using Android Native TTS and Piper neural TTS.
- Offline wake-word detection using openWakeWord / Porcupine lightweight keyword spotter.
- Local SQLite database (OP-SQLite / WatermelonDB) for conversations, memories, and audit logs.
- Native tool integrations: Notes, Tasks, Device State, Alarms, Calendar read/write.
- 3-tier security model with explicit interactive confirmation modals for high-impact actions.

### 4.2 Out of Scope (MVP)
- Mandatory cloud accounts or telemetry dashboards.
- Multi-device cross-cloud synchronization.
- Complex multi-agent autonomous background swarms.
- On-device LoRA model fine-tuning.
