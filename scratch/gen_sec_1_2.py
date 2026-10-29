# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_doc(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Generated: {rel_path} ({len(content)} bytes)")

# ==============================================================================
# SECTION 1: PRODUCT & BUSINESS
# ==============================================================================

write_doc("docs/01_product_and_business/01_prd.md", """# Product Requirements Document (PRD)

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

$$\\text{WAKE} \\longrightarrow \\text{LISTEN} \\longrightarrow \\text{TRANSCRIBE} \\longrightarrow \\text{UNDERSTAND} \\longrightarrow \\text{RECALL} \\longrightarrow \\text{REASON} \\longrightarrow \\text{ACT} \\longrightarrow \\text{SPEAK}$$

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
  - Wake-word trigger to active microphone capture: $\\le 120\\text{ ms}$.
  - Speech-To-Text (STT) 3-second utterance transcription: $\\le 450\\text{ ms}$.
  - LLM Time-To-First-Token (0.5B Q4_K_M): $\\le 350\\text{ ms}$.
  - LLM Generation Speed: $\\ge 20\\text{ tokens/sec}$ on mid-tier SoC.
  - Text-To-Speech (TTS) audio start: $\\le 200\\text{ ms}$ from first sentence completion.
- **Resource Footprint:**
  - Background standby RAM: $\\le 90\\text{ MB}$.
  - Active conversation RAM: $\\le 1.8\\text{ GB}$ (including model weights).
  - Battery consumption: $\\le 1.2\\%\\text{ per hour}$ in continuous wake-word listening mode; $\\le 4.5\\%\\text{ per 30 minutes}$ of continuous voice dialogue.
- **Tool Execution Accuracy:** $\\ge 96\\%$ valid JSON parameter generation on standard eval benchmarks.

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
""")

write_doc("docs/01_product_and_business/02_product_vision_and_strategy.md", """# Product Vision & Strategy

**Document ID:** DOC-PROD-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Architecture & Systems Engineering Team  
**Classification:** Strategic Planning Document  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | Expo Development Build  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Strategy & Architecture Group | Comprehensive product vision, strategic horizons, and Expo SDK 58 ecosystem alignment. |

---

## 1. Strategic Intent: The Sovereign Edge

The conversational AI market is bifurcating into:
1. **Hyperscale Cloud AI (The Panopticon Model):** Massive models hosted in centralized server farms requiring continuous internet and unencrypted ingest of intimate user conversations.
2. **Edge Sovereign AI (The Personal Sanctuary Model):** Compact, distilled, quantized models (0.5B–3B parameters) executing directly on user-owned mobile hardware.

The **Local Private AI Voice Agent** is positioned exclusively to lead Category 2. Built on **Expo SDK 58**, the product combines the rapid cross-platform developer velocity of modern React Native with bare-metal C++ NDK compute kernels.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          STRATEGIC PILLARS                             │
├─────────────────┬──────────────────┬─────────────────┬─────────────────┤
│ 1. Zero Cloud   │ 2. Edge-First    │ 3. Deterministic│ 4. Expo SDK 58  │
│    Dependencies │    Performance   │    Agency       │    Modularity   │
│                 │                  │                 │                 │
│ No servers, no  │ Sub-second voice │ Strict JSON     │ Expo Modules API│
│ per-token API   │ loop; low battery│ schemas; 3-tier │ + Config Plugins│
│ costs, zero     │ footprint; fast  │ security model; │ clean native NDK│
│ latency jitter  │ cold-start boot  │ user in the loop│ integration     │
└─────────────────┴──────────────────┴─────────────────┴─────────────────┘
```

---

## 2. Strategic Horizons

```mermaid
flowchart LR
    H1["Horizon 1: Local AI Assistant (Months 0-6)<br/>Expo SDK 58 + Dev Client"] --> H2["Horizon 2: Autonomous Local Agent (Months 6-18)<br/>Multi-modal & ReAct Loops"]
    H2 --> H3["Horizon 3: Private AI Platform (Months 18-36)<br/>Local Plugin Marketplace"]
    H3 --> H4["Horizon 4: Enterprise Sovereign Fleet (Year 3+)<br/>Air-Gapped MDM Deployment"]
```

### Horizon 1: Local AI Assistant (Months 0–6)
- Stabilize Expo SDK 58 development builds on ARM64 Android devices.
- Deliver sub-second voice loop, Whisper-tiny STT, Qwen2.5-0.5B LLM, and local SQLite memory.

### Horizon 2: Autonomous Local Agent (Months 6–18)
- Multi-step local reasoning, background proactive workflows, and lightweight local Vision-Language Models (Moondream/SmolVLM).

### Horizon 3: Private AI Platform (Months 18–36)
- Expo Config Plugin marketplace for 3rd-party Android app integrations and zero-retention BYOK home server relays.

### Horizon 4: Enterprise Sovereign Fleet (Year 3+)
- Centrally deployed, zero-data-retention mobile AI assistants for defense, healthcare, and legal enterprise fleets.
""")

write_doc("docs/01_product_and_business/03_business_model_and_monetization.md", """# Business Model & Monetization Strategy

**Document ID:** DOC-PROD-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Product Strategy & Finance Group  
**Classification:** Business & Financial Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Strategy & Finance Group | Complete unit economics, monetization tiers, and zero-COGS financial modeling. |

---

## 1. Financial Paradigm: The Zero-COGS Advantage

Traditional cloud AI software suffers from an inverted unit economics dilemma: as daily active users (DAU) and engagement increase, Cost of Goods Sold (COGS) explodes linearly due to cloud GPU token pricing.

$$\\text{Marginal COGS per Query} = \\$0.00$$

Under the Local Private AI Voice Agent paradigm, compute is decentralized to user-owned smartphones. This enables high gross margins ($>92\\%$) and sustainable one-time purchase or low-cost recurring subscription models without exposure to GPU hosting volatility.

---

## 2. Monetization Tiers

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        MONETIZATION TIERS                              │
├─────────────────┬──────────────────┬─────────────────┬─────────────────┤
│ Tier 1: Core    │ Tier 2: Pro      │ Tier 3: Hybrid  │ Tier 4:         │
│ Open Source /   │ Power User       │ BYOK Gateway    │ Enterprise Fleet│
│ Community       │ ($29.99 One-Time │ ($4.99 / Month) │ ($12 / Seat/Mo) │
│ ($0.00 Free)    │ or $2.99 / Mo)   │                 │                 │
├─────────────────┼──────────────────┼─────────────────┼─────────────────┤
│ • 0.5B Baseline │ • Multi-model    │ • Zero-retention│ • Centralized   │
│   LLM (Qwen2.5) │   pack downloader│   encrypted sync│   MDM deployment│
│ • Whisper Tiny  │ • Specialized    │ • BYOK router   │ • Custom domain │
│ • Android Native│   domain prompts │   (OpenAI, Claude│   models (legal/│
│   TTS           │ • Neural Piper   │   or self-hosted│   medical)      │
│ • Core local    │   custom voices  │   home Ollama)  │ • Strict audit  │
│   tools (alarms,│ • Infinite memory│ • Encrypted web │   compliance    │
│   notes)        │   vector search  │   search scraper│ • SLA support   │
└─────────────────┴──────────────────┴─────────────────┴─────────────────┘
```
""")

write_doc("docs/01_product_and_business/04_product_roadmap.md", """# Comprehensive Product Roadmap

**Document ID:** DOC-PROD-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Product Management & Technical Leadership  
**Classification:** Product Planning Roadmap  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | EAS Build & Development Client  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Product Leadership Group | Complete 4-phase milestone roadmap aligned with Expo SDK 58 development builds and Expo Modules. |

---

## 1. Roadmap Overview & Timeline

```text
2026 Q4                  2027 Q1                  2027 Q2                  2027 Q3                  2027 Q4+
───┬────────────────────────┬────────────────────────┬────────────────────────┬────────────────────────┬────────►
   │ Phase 0: Foundations   │ Phase 1: MVP Core      │ Phase 2: Agent Tools   │ Phase 3: Semantic      │ Phase 4: Platform
   │ & Expo 58 Modules      │ Voice & Local LLM      │ & Android OS Control   │ Memory & Knowledge     │ & Hybrid Fleets
   │ • Expo SDK 58 setup    │ • Full Audio Loop      │ • Tool Execution Sandbx│ • Vector Embeddings    │ • BYOK Zero-Trace
   │ • llama.cpp JNI module │ • Local SQLite Storage │ • 3-Tier Confirmations │ • Local RAG on Docs    │ • Enterprise MDM
   │ • Silero VAD + Whisper │ • Core Voice UI Orb    │ • Calendar & Alarms    │ • Neural Piper Voices  │ • WearOS Companion
```

---

## 2. Phase-by-Phase Release Milestones

### Phase 0: Technical Feasibility & Expo 58 Module Integration (Weeks 1–4)
- **Objective:** Establish Expo SDK 58 base project, configure `expo-dev-client`, compile `llama.cpp` dynamic library via Expo Config Plugin, and benchmark Whisper.cpp.
- **Key Deliverables:**
  - [x] Configure `expo@58.0.5` project with New Architecture enabled.
  - [x] Implement `expo-local-llama` custom Expo Module wrapping C++ `llama.cpp`.
  - [x] Implement `plugins/withVoiceAgentService.js` Config Plugin for microphone foreground service.
  - [x] Feasibility sign-off: $> 20\\text{ tokens/sec}$ and $< 450\\text{ ms}$ STT latency achieved on Snapdragon 778G reference hardware.

### Phase 1: MVP Core Voice Loop & Local Assistant (Weeks 5–12)
- **Objective:** Production-grade end-to-end voice loop running entirely in Airplane Mode with Expo Development Build.
- **Key Deliverables:**
  - [ ] Speech-To-Text module with Whisper-tiny.en streaming chunks.
  - [ ] AI Orchestrator running single-turn local conversation and streaming markdown response.
  - [ ] Android native TTS playback synchronized with token streaming.
  - [ ] Persistent conversation history in local SQLite via OP-SQLite.
  - [ ] Dynamic visual voice orb responding to audio amplitude.
  - [ ] Simulation mode fallback when running in Expo Go v58.0.5.

### Phase 2: Agentic Tool Execution & Device Automation (Weeks 13–20)
- **Objective:** Enable the local model to reliably invoke native Android tools with deterministic safety boundaries.

### Phase 3: Semantic Memory, Local RAG & High-Fidelity Audio (Weeks 21–28)
- **Objective:** Long-term factual memory retention and high-quality voice personality.

### Phase 4: Hybrid Gateway, Extensibility & Enterprise Fleet (Weeks 29–36+)
- **Objective:** Optional cloud hybrid escalation and enterprise fleet governance.
""")

write_doc("docs/01_product_and_business/05_user_personas_and_user_journeys.md", """# User Personas & Detailed User Journeys

**Document ID:** DOC-PROD-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** UX Research & Product Design Group  
**Classification:** User Experience Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | UX Research Group | Persona archetypes, empathy maps, and end-to-end offline voice journeys. |

---

## 1. Persona Archetypes

### Persona A: The Privacy-Conscious Executive (Elena, 44)
- **Role:** Chief Legal Officer at a multinational consultancy.
- **Context:** Carries confidential client information and litigation strategies. Constantly travels internationally.
- **Primary Need:** Absolute certainty that zero audio or textual data leaves her device.

### Persona B: The Off-Grid Field Engineer (Marcus, 32)
- **Role:** Telecommunications & Infrastructure Field Technician.
- **Context:** Works on remote cellular towers and offshore installations with zero cellular reception.
- **Primary Need:** 100% reliable voice-to-action execution in Airplane Mode.

### Persona C: The Mobile Power User / Digital Minimalist (Kiran, 27)
- **Role:** Freelance Software Engineer & Privacy Advocate.
- **Context:** Runs custom Android ROMs (GrapheneOS / CalyxOS) and monitors network egress with Wireshark.
- **Primary Need:** Open-source transparency, inspectable local database, single-click data shredding.

---

## 2. End-to-End User Journey Maps

```mermaid
journey
    title Elena's In-Flight Offline Voice Workflow (Expo Dev Build)
    section Pre-Flight Boarding
      Puts phone in Airplane Mode: 5: Elena
      Launches Local Private AI (Expo Dev Build): 5: Elena
      Checks Privacy Status Indicator (Green - Offline): 5: Elena
    section In-Flight Dictation & Reasoning
      Activates voice: "Summarize key points for tomorrow": 5: Elena
      Whisper transcribes audio locally in 380ms: 5: Elena
      Local LLM synthesizes response in 1.6 seconds: 5: Elena
      Elena dictates: "Remember that counter-party deadline is Friday 4 PM": 5: Elena
      AI confirms memory extraction locally: 5: Elena
    section Post-Flight Retrieval
      Elena wakes assistant at luggage carousel: 5: Elena
      Elena asks: "What was the counter-party deadline?": 5: Elena
      Assistant recalls memory instantly from local SQLite: 5: Elena
      Elena inspects Privacy Audit Log (0 bytes transmitted): 5: Elena
```
""")

# ==============================================================================
# SECTION 2: CORE ARCHITECTURE
# ==============================================================================

write_doc("docs/02_core_architecture/01_system_architecture.md", """# System Architecture Specification

**Document ID:** DOC-ARCH-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Principal Systems Architect  
**Classification:** Core Engineering Specification  
**Platform:** Android 11+ (API 30+)  
**App Framework:** Expo SDK 58 (`expo@58.0.5`) | React Native 0.76+ (Hermes Engine)  
**Native Architecture:** Expo Modules API | Android NDK C++20 | Kotlin Coroutines  
**Runtime:** Expo Development Build (`expo-dev-client`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | Formal 5-layer local-first architecture specification incorporating Expo SDK 58, Expo Modules API, and Expo Development Build vs Expo Go client boundaries. |

---

## 1. Architectural Philosophy & 5-Layer Stack

The system is constructed as a 5-layer decoupled, local-first stack. The language model runtime is treated as an untrusted computation engine that never possesses direct access to Android operating system capabilities or raw storage APIs.

```text
┌────────────────────────────────────────────────────────────────────────┐
│             LAYER 1: PRESENTATION LAYER (EXPO SDK 58 / REACT)          │
│  • Voice Orb Visualizer  • Conversation Timeline  • Memory Explorer    │
│  • Privacy Dashboard     • Model Downloader UI    • Action Modals      │
│  • Expo Go v58.0.5 Simulation Mode Detection (`Constants.appOwnership`)│
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Unidirectional State Flow
┌───────────────────────────────────▼────────────────────────────────────┐
│            LAYER 2: TYPESCRIPT AI ORCHESTRATION ENGINE (HERMES)        │
│  • Conversation State Machine     • Intent Classifier                  │
│  • Prompt Builder & Token Budget  • ReAct Agent Loop                   │
│  • Grammar & Schema Validator     • Local Memory Retriever (BM25/Vec)  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Expo Modules API / JSI TurboModules
┌───────────────────────────────────▼────────────────────────────────────┐
│              LAYER 3: EXPO MODULES & NATIVE BRIDGE INTERFACE           │
│  • expo-local-ai (JSI)   • expo-voice-service (JSI)                    │
│  • expo-agent-tools      • op-sqlite / watermelondb-jsi                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Kotlin Coroutines & Flow
┌───────────────────────────────────▼────────────────────────────────────┐
│            LAYER 4: KOTLIN OS SERVICES & TOOL SUBSYSTEM (ANDROID)      │
│  • VoiceForegroundService (ForegroundServiceType="microphone")         │
│  • AudioRecord Streamer (16kHz PCM) • 3-Tier Security Gatekeeper       │
│  • Android System Tool Providers    • Encrypted SQLite Room Database   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ JNI Native Bindings (C++20 NDK)
┌───────────────────────────────────▼────────────────────────────────────┐
│         LAYER 5: EMBEDDED C++ ACCELERATED INFERENCE KERNELS            │
│  • llama.cpp (LLM Inference)      • Whisper.cpp (Speech-to-Text)       │
│  • Silero-VAD (Voice Activity)    • Piper / Sherpa-ONNX (Text-to-Speech│
│  • Hardware Acceleration: ARM NEON, OpenCL, Vulkan Compute, Android NNAPI│
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Expo SDK 58 Runtime Environments

### 2.1 Expo Development Build (`expo-dev-client`) — Production Target
To support bare-metal C++ NDK execution (`libllama_engine.so`, `libwhisper.so`), low-latency audio capture via `AudioRecord`, and persistent background listening, the application compiles via **Expo Development Build**:
- Built via `npx expo run:android` or EAS Build (`eas build --profile development --platform android`).
- Incorporates custom Expo Modules written in Kotlin and C++20.
- Uses Expo Config Plugins (`plugins/withVoiceAgentService.js`) to inject native service manifests and permissions deterministically.

### 2.2 Expo Go Client (v58.0.5) — UI Prototyping & Mock Simulation Mode
When launched in standard Expo Go v58.0.5:
```typescript
import Constants, { AppOwnership } from 'expo-constants';

export const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

export function getInferenceEngine(): IModelRuntime {
  if (isExpoGo) {
    console.warn("Running in Expo Go v58.0.5: On-device C++ NDK is unavailable. Falling back to Mock Simulation Runtime.");
    return new MockSimulationRuntime();
  }
  return new NativeLlamaRuntime();
}
```
This enables rapid styling, navigation, and visualizer prototyping on any developer workstation without requiring an Android NDK build environment.

---

## 3. High-Level Data Flow Sequence

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Mic as Android AudioRecord
    participant VAD as Silero-VAD (C++)
    participant STT as Whisper.cpp (C++)
    participant Orch as AI Orchestrator (Hermes)
    participant Mem as Memory Store (SQLite)
    participant LLM as llama.cpp (C++)
    participant Tool as Tool Engine (Kotlin)
    participant TTS as Piper TTS (C++)
    participant Spk as AudioTrack (Android)

    User->>Mic: Spoken utterance ("Set alarm for 7 AM")
    Mic->>VAD: Stream 16kHz PCM audio frames
    VAD-->>Mic: Speech detected -> Capture window
    VAD-->>STT: Speech endpoint detected (Silence > 400ms)
    STT->>STT: Offline acoustic & language decode
    STT-->>Orch: Emits text: "Set alarm for 7 AM"
    Orch->>Mem: Query relevant context & preferences
    Mem-->>Orch: Context payload
    Orch->>LLM: Formatted prompt with Tool JSON Schemas
    LLM-->>Orch: Emits Tool Call: {"tool": "set_alarm", "params": {"time": "07:00"}}
    Orch->>Tool: Validate schema & execute tool
    Tool->>Tool: Check permission & invoke AlarmManager
    Tool-->>Orch: Tool Result: {"status": "success", "alarm_id": 104}
    Orch->>LLM: Prompt with Tool Result
    LLM-->>Orch: Emits text: "Alarm set for 7:00 AM."
    Orch->>TTS: Stream sentence text
    TTS->>Spk: Synthesize and stream audio chunks
    Spk-->>User: Spoken audio confirmation
```
""")

write_doc("docs/02_core_architecture/02_module_architecture.md", """# Module Architecture & Component Decomposition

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
""")

write_doc("docs/02_core_architecture/03_application_lifecycle_architecture.md", """# Application Lifecycle & Resource Management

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
""")

write_doc("docs/02_core_architecture/04_event_and_state_management_architecture.md", """# Event & State Management Architecture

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
""")

write_doc("docs/02_core_architecture/05_configuration_management.md", """# Configuration Management Architecture

**Document ID:** DOC-ARCH-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Platform Systems Engineer  
**Classification:** Configuration Specification  
**Framework:** Expo SDK 58 (`app.json` + Runtime Config)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Platform Architecture Group | Hierarchical config schema, Expo app.json plugins, and runtime thermal overrides. |

---

## 1. Expo Config Plugins Integration (`app.json`)

Expo SDK 58 leverages `app.json` config plugins to configure native Android manifests without manual `android/` directory hacking:

```json
{
  "expo": {
    "name": "LocalPrivateAIAgent",
    "slug": "local-private-ai-agent",
    "version": "1.0.0",
    "sdkVersion": "58.0.0",
    "platforms": ["android"],
    "plugins": [
      [
        "./plugins/withVoiceAgentService",
        {
          "foregroundServiceType": "microphone",
          "enableWakeLock": true
        }
      ],
      [
        "./plugins/withLlamaCpp",
        {
          "enableVulkan": true,
          "enableOpenCL": true
        }
      ]
    ]
  }
}
```

---

## 2. 4-Tier Precedence Hierarchy

$$\\text{Resolved Config} = \\text{Static Defaults} \\triangleleft \\text{Hardware Profile} \\triangleleft \\text{User Preferences} \\triangleleft \\text{Thermal Overrides}$$
""")

print("Sections 1 & 2 written successfully.")
