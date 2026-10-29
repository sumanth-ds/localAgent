# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_doc(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Generated: {rel_path}")

# ==============================================================================
# SECTION 1: PRODUCT & BUSINESS
# ==============================================================================

# 1.1 PRD
write_doc("docs/01_product_and_business/01_prd.md", """# Product Requirements Document (PRD)

**Document ID:** DOC-PROD-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Architecture & Systems Engineering Team  
**Classification:** Confidential - Product & Engineering Specification  
**Target Platform:** Android 11+ (API Level 30+) | React Native 0.74+ | Kotlin 1.9+  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Core Architecture Group | Formalized baseline product requirements document for Local Private AI Voice Agent. |

---

## 1. Executive Summary

The **Local Private AI Voice Agent** is a privacy-first, offline-first personal assistant built natively for Android. Unlike existing voice assistants (Google Assistant, Siri, Alexa) or cloud LLM wrappers (ChatGPT, Claude) that stream raw voice audio and conversational payloads to centralized data centers, this application executes every stage of the intelligence loop directly on the physical mobile device:

$$\\\\text{WAKE} \\\\longrightarrow \\\\text{LISTEN} \\\\longrightarrow \\\\text{TRANSCRIBE} \\\\longrightarrow \\\\text{UNDERSTAND} \\\\longrightarrow \\\\text{RECALL} \\\\longrightarrow \\\\text{REASON} \\\\longrightarrow \\\\text{ACT} \\\\longrightarrow \\\\text{SPEAK}$$

The core value proposition is uncompromising data sovereignty: **Your thoughts, spoken words, personal memories, and schedule never leave your hardware.**

---

## 2. Product Vision & Principles

### 2.1 Vision
To deliver an intelligent personal companion that delivers state-of-the-art conversational assistance, semantic memory recall, and device task automation without requiring an active internet connection or transmitting a single byte of telemetry to cloud infrastructure.

### 2.2 Guiding Principles
1. **Local-First & Offline-Default:** 100% of core features (wake, voice transcription, reasoning, memory, tool invocation, voice synthesis) must operate flawlessly in Airplane Mode.
2. **Zero Involuntary Egress:** No background telemetry, no crash dumps containing PII, no model training on user interactions.
3. **Deterministic Safety Boundaries:** Small on-device models (~0.5B to 3B parameters) are inherently vulnerable to hallucinations and prompt injections. The system must enforce strict deterministic guardrails, schema validators, and explicit user confirmations for all device state modifications.
4. **Calm & Non-Intrusive UX:** The interface prioritizes voice-first ergonomics, glanceable UI states, low battery overhead, and zero dark patterns.

---

## 3. Product Goals & Success Metrics

### 3.1 Primary Goals
- Provide an end-to-end voice loop on Android with sub-second Time-To-First-Token (TTFT) and sub-2.5-second total perceived audio latency on mid-tier hardware (Snapdragon 778G / 6GB RAM).
- Implement a persistent, local semantic memory store allowing users to query, edit, and purge personal context.
- Support safe local tool execution (calendar, alarms, contacts, notes, device settings) using strict parameter validation and a 3-tier security confirmation model.
- Support interchangeable on-device model architectures via a decoupled model execution engine (GGUF via llama.cpp / ExecuTorch / ONNX Runtime).

### 3.2 Success Metrics (KPIs)
- **Zero Cloud Leakage:** 0 bytes of conversational or voice payload transmitted outside localhost across all automated network audit tests.
- **Latency Performance:** 
  - Wake-word trigger to active microphone capture: $\\\\le 120\\\\text{ ms}$.
  - Speech-To-Text (STT) 3-second utterance transcription: $\\\\le 450\\\\text{ ms}$.
  - LLM Time-To-First-Token (0.5B Q4_K_M): $\\\\le 350\\\\text{ ms}$.
  - LLM Generation Speed: $\\\\ge 18\\\\text{ tokens/sec}$ on mid-tier SoC.
  - Text-To-Speech (TTS) audio start: $\\\\le 200\\\\text{ ms}$ from first sentence completion.
- **Resource Footprint:**
  - Background standby RAM: $\\\\le 90\\\\text{ MB}$.
  - Active conversation RAM: $\\\\le 1.8\\\\text{ GB}$ (including model weights).
  - Battery consumption: $\\\\le 1.2\\\\%\\\\text{ per hour}$ in continuous wake-word listening mode; $\\\\le 4.5\\\\%\\\\text{ per 30 minutes}$ of continuous voice dialogue.
- **Tool Execution Accuracy:** $\\\\ge 96\\\\%$ valid JSON parameter generation on standard eval benchmark.

---

## 4. Target Personas & Scope

### 4.1 Target Personas
- **The Privacy Sovereign:** C-level executives, journalists, legal professionals, and software engineers who refuse to trust corporate cloud servers with sensitive notes, meeting dictations, and schedule items.
- **The Off-Grid Operator:** Field technicians, aviation personnel, maritime crew, and wilderness travelers who require intelligent assistance in zero-connectivity environments.
- **The Autonomous Android Enthusiast:** Users seeking an unbloated, non-ad-supported assistant that respects their battery, storage, and device hardware.

### 4.2 MVP Scope (In-Scope)
- Android 11+ application using React Native (UI/Orchestration) and Kotlin Native (Audio, JNI model runtimes, OS services).
- On-device speech recognition via Whisper.cpp (whisper-tiny.en / whisper-base.en) and Sherpa-ONNX.
- On-device LLM inference supporting Qwen2.5-0.5B-Instruct, SmolLM2-360M, and Llama-3.2-1B quantized in Q4_K_M / Q4_0.
- On-device voice synthesis using Android Native TTS and Piper/Sherpa-ONNX neural TTS.
- Offline wake-word detection using openWakeWord / Porcupine lightweight keyword spotter.
- Local SQLite database (OP-SQLite / Room) for conversations, memories, and audit logs.
- Native tool integrations: Notes, Tasks, Device State (Torch, Volume, Wi-Fi status), Alarms, Calendar read/write.
- 3-tier security model with explicit interactive confirmation modals for high-impact actions.

### 4.3 Non-Goals (Out of Scope for MVP)
- Cloud-hosted fallback LLMs (OpenAI, Anthropic) in the baseline free build.
- Multi-device cross-cloud synchronization.
- Complex multi-agent autonomous background swarms.
- Voice biometric speaker identification (verifying *who* is speaking).
- Custom on-device LoRA model fine-tuning.

---

## 5. Core User Stories & Acceptance Criteria

### US-001: Hands-Free Wake & Command Execution
- **As a user**, I want to speak a customizable wake phrase (e.g., "Hey Agent") while my phone is on the table, so that I can trigger an action without physically unlocking or tapping the device.
- **Acceptance Criteria:**
  - Wake-word engine detects phrase within 250ms at a false accept rate $< 1\\\\text{ per 24 hours}$.
  - Device emits a subtle audio-haptic chime and opens the microphone stream.
  - Visual overlay displays real-time listening state.
  - User can disable wake-word at any time via a dedicated hardware-mapped toggle.

### US-002: Offline Question Answering & Knowledge Synthesis
- **As a user**, I want to ask complex conceptual, mathematical, or summarization questions while in Airplane Mode, so that I have instant assistance anywhere.
- **Acceptance Criteria:**
  - System works identically with Wi-Fi and Cellular disabled.
  - Response streams tokens directly to the conversation UI with sub-second initial output.
  - Response does not crash or trigger Android ANR (Application Not Responding) dialogs under heavy thermal load.

### US-003: User-Controlled Semantic Memory
- **As a user**, I want to tell the assistant "Remember that my gate access code is 4821" and have it retrieve this fact weeks later when asked "What is my gate code?", while retaining the power to inspect, edit, or wipe that memory.
- **Acceptance Criteria:**
  - Memory extraction pipeline detects declarative personal facts and saves them to local storage with confidence scores.
  - Future queries retrieve the memory using hybrid keyword + vector similarity search.
  - Memory Explorer UI displays all stored facts with a 1-tap delete button and complete wipe option.

### US-004: Safe Android Device Automation
- **As a user**, I want to tell the assistant "Set an alarm for 6:30 AM tomorrow" or "Turn on the flashlight", and have it perform the action securely.
- **Acceptance Criteria:**
  - Agent parses user intent and generates strict schema-compliant tool calls.
  - Read-only actions (check calendar, get battery) execute immediately.
  - Reversible actions (set alarm, create draft note) execute with an undo snackbar notification.
  - Irreversible actions (delete calendar event, purge memory) halt execution and present a confirmation modal requiring explicit touch confirmation.

---

## 6. Functional & Technical Requirements Matrix

| ID | Module | Requirement Description | Priority |
| :--- | :--- | :--- | :--- |
| **FR-001** | Audio Pipeline | Capture 16kHz 16-bit mono PCM audio with real-time VAD (Silero-VAD). | P0 (Must) |
| **FR-002** | STT Engine | Offline transcription with $< 15\\\\%\\\\text{ WER}$ on standard clean audio benchmarks. | P0 (Must) |
| **FR-003** | Model Runtime | C++ native inference wrapper running quantized GGUF / ONNX models via mmap. | P0 (Must) |
| **FR-004** | Orchestrator | ReAct reasoning loop with maximum iteration limit ($N=3$) to avoid infinite token loops. | P0 (Must) |
| **FR-005** | Tool Engine | Strict JSON Schema validation rejecting malformed parameters before calling Android APIs. | P0 (Must) |
| **FR-006** | Local Storage | Encrypted SQLite database using SQLCipher or Android Keystore backed keys. | P0 (Must) |
| **FR-007** | Memory Engine | Hybrid FTS5 keyword + Vector embedding store for instant semantic retrieval. | P1 (High) |
| **FR-008** | Wake Word | Background service with low-power wakelock optimization and Doze mode resilience. | P1 (High) |
| **FR-009** | Privacy Audit | Real-time audit log recording every tool invocation, mic access, and memory query. | P1 (High) |
| **FR-010** | Model Manager | In-app catalog allowing users to download, verify, switch, or delete model weights. | P2 (Medium) |

---

## 7. Assumptions & Technical Constraints
1. **Device Hardware Floor:** Minimum 4GB physical RAM (6GB recommended) and Android OS version 11 (API level 30) or higher.
2. **Storage Allocation:** Application package is $\\\\sim 85\\\\text{ MB}$; initial model weights (0.5B Q4_K_M + Whisper tiny + Piper voices) require $\\\\sim 650\\\\text{ MB}$ of internal storage.
3. **OS Background Restrictions:** Aggressive battery management implementations (e.g., Xiaomi MIUI/HyperOS, Samsung OneUI) may terminate long-running foreground services unless the user explicitly grants "Unrestricted Battery" permissions.
""")

# 1.2 Product Vision & Strategy
write_doc("docs/01_product_and_business/02_product_vision_and_strategy.md", """# Product Vision & Strategy

**Document ID:** DOC-PROD-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Architecture & Systems Engineering Team  
**Classification:** Strategic Planning Document  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Strategy & Architecture Group | Initial comprehensive product vision, strategic horizons, and competitive moat analysis. |

---

## 1. Executive Strategic Intent

The conversational AI market is currently undergoing a structural bifurcation:
1. **Hyperscale Cloud AI (The Panopticon Model):** Massive models (100B–1T+ parameters) hosted in centralized server farms, monetized via recurring subscription fees or surveillance advertising, requiring constant high-bandwidth internet connectivity and unencrypted ingest of intimate user conversations.
2. **Edge Sovereign AI (The Personal Sanctuary Model):** Small, highly distilled, quantized models (0.5B–3B parameters) executing directly on modern mobile Neural Processing Units (NPUs) and mobile CPUs, where the user owns the hardware, the software runs locally, and data never leaves the device.

The **Local Private AI Voice Agent** is positioned exclusively to lead Category 2. Our strategic thesis is that **privacy and offline utility are not merely compliance checkboxes, but foundational product features that create sustainable customer lock-in and zero marginal operating costs.**

---

## 2. Strategic Pillars

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          STRATEGIC PILLARS                             │
├─────────────────┬──────────────────┬─────────────────┬─────────────────┤
│ 1. Zero Cloud   │ 2. Edge-First    │ 3. Deterministic│ 4. Hardware-    │
│    Dependencies │    Performance   │    Agency       │    Agnostic     │
│                 │                  │                 │    Extensibility│
│ No servers, no  │ Sub-second voice │ Strict JSON     │ Modular C++     │
│ per-token API   │ loop; low battery│ schemas; 3-tier │ runtime core;   │
│ costs, zero     │ footprint; fast  │ security model; │ runs across all │
│ latency jitter  │ cold-start boot  │ user in the loop│ ARM64 Androids  │
└─────────────────┴──────────────────┴─────────────────┴─────────────────┘
```

### Pillar 1: Zero Cloud Dependencies
By eliminating cloud LLM APIs, our marginal cost per query is exactly **$0.00**. This enables business model independence from cloud providers, shields users from service outages, and guarantees indefinite product longevity without recurring server maintenance costs.

### Pillar 2: Edge-First Performance
Instead of attempting to run multi-gigabyte models that throttle mobile CPUs, our architecture pairs hyper-compact, task-distilled instruct models (0.5B to 1B) with native C++ execution kernels (llama.cpp / ExecuTorch), delivering immediate token streaming and negligible thermal impact.

### Pillar 3: Deterministic Agency
Small models cannot be trusted with unbounded execution privileges. The product enforces a strict architectural boundary: the LLM functions strictly as a parser, reasoner, and schema emitter; deterministic native Kotlin services perform validation, confirmation checks, and API executions.

### Pillar 4: Hardware-Agnostic Extensibility
Rather than binding exclusively to proprietary vendor SDKs (e.g., Qualcomm QNN or Samsung NPU SDK), the system provides an open abstraction layer that supports CPU (NEON), GPU (OpenCL/Vulkan), and NPU (NNAPI / Android ML) backends automatically based on hardware capability detection.

---

## 3. The 3-Year Strategic Horizon

```mermaid
flowchart LR
    H1["Horizon 1: Local AI Assistant (Months 0-6)"] --> H2["Horizon 2: Autonomous Local Agent (Months 6-18)"]
    H2 --> H3["Horizon 3: Private AI Platform (Months 18-36)"]
    H3 --> H4["Horizon 4: Enterprise Sovereign Fleet (Year 3+)"]
```

### Horizon 1: Local AI Assistant (MVP & Stabilization)
- Focus: Flawless offline voice interaction, sub-second transcription, local LLM Q&A, explicit declarative memory, basic Android system tools (alarms, notes, flashlight, calendar read).
- Target Market: Privacy enthusiasts, developers, and mobile power users.

### Horizon 2: Autonomous Local Agent
- Focus: Multi-step local reasoning (ReAct loops), background proactive workflows, semantic memory consolidation, multi-modal local image comprehension (via lightweight Vision-Language Models like Moondream or SmolVLM).
- Target Market: Knowledge workers, mobile field professionals, off-grid specialists.

### Horizon 3: Private AI Platform
- Focus: Local SDK and plugin marketplace for 3rd-party Android app integration; optional zero-knowledge encrypted hybrid gateway allowing users to route heavy reasoning to their own self-hosted home servers (e.g., Ollama / vLLM) via secure WireGuard tunnels.
- Target Market: Tech-forward consumers, smart home enthusiasts, SME professionals.

### Horizon 4: Enterprise Sovereign Fleet
- Focus: Centrally deployed, zero-data-retention mobile AI assistants for defense, healthcare, legal, and financial enterprise fleets where corporate data leakage is a regulatory violation.
- Target Market: Regulated enterprises, healthcare systems, government defense contractors.

---

## 4. Competitive Moat & Defensive Strategy

| Vector | Big Tech Cloud Assistants (Google, Apple, Alexa) | Open-Source Cloud Wrappers | Local Private AI Voice Agent (This Product) |
| :--- | :--- | :--- | :--- |
| **Privacy Paradigm** | Data harvested for ad targeting or model training | Data proxied through third-party APIs (OpenAI/Anthropic) | **100% On-Device Sovereignty; 0 bytes egress** |
| **Connectivity** | Completely broken or severely crippled offline | Inoperable offline | **100% Fully Functional in Airplane Mode** |
| **Inference Cost** | Subsidized by advertising / subscription | $0.002 - $0.03 per turn API fees | **$0.00 Marginal Cost; user owns the compute** |
| **Customizability** | Locked walled garden; corporate censorship | Dependent on remote API availability | **Interchangeable GGUF models, prompts, & tools** |
| **Speed / Jitter** | Dependent on LTE/5G network latency and queueing | Variable network latency (1-4 seconds) | **Deterministic local hardware latency (<800ms TTFT)** |
""")

# 1.3 Business Model & Monetization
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
| 1.0.0 | 2026-10-29 | Strategy & Finance Group | Complete unit economics, monetization tiers, and enterprise packaging specification. |

---

## 1. Financial Paradigm: The Zero-COGS Advantage

Traditional cloud AI software suffers from an inverted unit economics dilemma: **as daily active users (DAU) and engagement increase, Cost of Goods Sold (COGS) explodes linearly due to cloud GPU token pricing.**

$$\\\\text{Cloud AI Profit} = \\\\text{Subscription Revenue} - \\\\left( \\\\text{DAU} \\\\times \\\\text{Queries/Day} \\\\times \\\\text{Cost per Token} \\\\right) - \\\\text{Fixed Overhead}$$

Under the **Local Private AI Voice Agent** paradigm, compute is decentralized to user-owned smartphones. COGS per inference query is strictly **zero**:

$$\\\\text{Marginal COGS} = \\\\$0.00$$

This architectural decoupling enables high gross margins ($>92\\\\%$) and sustainable one-time purchase or low-cost recurring subscription models without exposure to GPU hosting volatility.

---

## 2. Monetization Architecture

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

---

## 3. Product Tier Breakdown

### 3.1 Tier 1: Community Baseline (Free / Open Core)
- **Objective:** Maximizing global adoption, word-of-mouth distribution, and GitHub developer community contributions.
- **Capabilities:**
  - Full local voice loop (Wake word, Whisper STT, Qwen2.5-0.5B LLM, System TTS).
  - Airplane mode operation.
  - Basic local tool suite (Clock, Notes, Flashlight, Volume, Battery status).
  - Explicit local memory up to 25 items.

### 3.2 Tier 2: Pro Power User ($29.99 Lifetime or $2.99 / Month)
- **Target:** Power users, productivity enthusiasts, and privacy-conscious professionals.
- **Capabilities:**
  - **Model Catalog Access:** 1-click download of larger, specialized quantized models (SmolLM2-1.7B, Llama-3.2-1B/3B, DeepSeek-R1-Distill-1.5B).
  - **High-Fidelity Neural TTS:** 40+ offline Piper neural voice models with customizable prosody, pitch, and speed.
  - **Unlimited Vector Semantic Memory:** SQLite-VSS / vector embedding search across years of notes and conversation logs.
  - **Advanced Tool Integration:** Full 2-way Google Calendar / Device Calendar sync, Contacts integration, File system document parsing (PDF, Markdown, TXT).
  - **Encrypted Local Backup:** Automated, password-protected local backups with AES-256 encryption.

### 3.3 Tier 3: Hybrid BYOK Gateway ($4.99 / Month)
- **Target:** Users who want offline privacy for daily operations, but occasionally require 70B+ model reasoning or internet search.
- **Capabilities:**
  - **Bring-Your-Own-Key (BYOK):** Configure private API keys for OpenAI, Anthropic, DeepSeek, or a personal self-hosted Ollama server via WireGuard.
  - **Zero-Data-Retention Ephemeral Relay:** An open-source, stateless reverse proxy that strips client metadata, proxies the request, and verifies zero server-side caching.
  - **Smart Router:** Automatically decides whether to handle a query locally (85% of queries) or dispatch to the user's remote endpoint (15% of queries) based on prompt complexity scoring.

### 3.4 Tier 4: Sovereign Enterprise ($12 / Seat / Month)
- **Target:** Law firms, defense contractors, healthcare organizations, and government agencies.
- **Capabilities:**
  - Deployment via Enterprise Mobility Management (EMM / MDM like Microsoft Intune, MobileIron).
  - Enforced local-only lockdown (disables all network interfaces at application build level).
  - Pre-loaded domain knowledge bases (medical terminology, legal statutory references).
  - Cryptographically signed audit logs for regulatory compliance (HIPAA, GDPR, CJIS).

---

## 4. Financial Projections & TCO Analysis

### 4.1 Total Cost of Ownership (TCO) Comparison (Per 100,000 Users)

| Cost Category | Cloud AI Assistant (100k Active Users) | Local Private AI Voice Agent (100k Active Users) |
| :--- | :--- | :--- |
| **GPU Inference (Cloud)** | $180,000 / month ($0.002/turn × 30 turns/day) | **$0.00** (Processed on device) |
| **Speech STT / TTS Cloud API**| $45,000 / month ($0.006/min audio) | **$0.00** (Processed on device) |
| **Cloud Database / Storage** | $12,000 / month (Multi-region Postgres) | **$0.00** (Local SQLite) |
| **Model Asset CDN Delivery** | $500 / month | $2,200 / month (Initial model file downloads) |
| **Engineering / DevOps** | $40,000 / month (High reliability cluster ops) | $15,000 / month (Client release engineering) |
| **Total Monthly Burn** | **$277,500 / month** | **$17,200 / month** |
| **Annualized Cost** | **$3,330,000 / year** | **$206,400 / year** |

> **Key Takeaway:** The local architecture operates at **less than 6.5% of the operational expenditure** of an equivalent cloud AI service, completely insulating the business from venture capital subsidization traps.
""")

# 1.4 Product Roadmap
write_doc("docs/01_product_and_business/04_product_roadmap.md", """# Comprehensive Product Roadmap

**Document ID:** DOC-PROD-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Product Management & Technical Leadership  
**Classification:** Product Planning Roadmap  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Product Leadership Group | Complete 4-phase milestone roadmap, sprint breakdown, and release criteria. |

---

## 1. Roadmap Overview & Timeline

```text
2026 Q4                  2027 Q1                  2027 Q2                  2027 Q3                  2027 Q4+
───┬────────────────────────┬────────────────────────┬────────────────────────┬────────────────────────┬────────►
   │ Phase 0: Foundations   │ Phase 1: MVP Core      │ Phase 2: Agent Tools   │ Phase 3: Semantic      │ Phase 4: Platform
   │ & Native C++ Spikes    │ Voice & Local LLM      │ & Android OS Control   │ Memory & Knowledge     │ & Hybrid Fleets
   │ • llama.cpp on ARM64   │ • Full Audio Loop      │ • Tool Execution Sandbx│ • Vector Embeddings    │ • BYOK Zero-Trace
   │ • Silero VAD + Whisper │ • Local SQLite Storage │ • 3-Tier Confirmations │ • Local RAG on Docs    │ • Enterprise MDM
   │ • RN TurboModules      │ • Core Voice UI Orb    │ • Calendar & Alarms    │ • Neural Piper Voices  │ • WearOS Companion
```

---

## 2. Phase-by-Phase Release Milestones

### Phase 0: Technical Feasibility & Runtime Validation (Weeks 1–4)
- **Objective:** De-risk native Android JNI execution, evaluate quantized LLM tokens/second, benchmark Whisper.cpp inference latency.
- **Key Deliverables:**
  - [x] Functional Kotlin JNI wrapper invoking `llama.cpp` dynamic library on ARM64 Android device.
  - [x] Memory bandwidth and thermal benchmark comparing Qwen2.5-0.5B vs SmolLM2-360M in Q4_K_M.
  - [x] AudioRecord continuous buffer pipeline integrated with Silero-VAD native binary.
  - [x] Feasibility sign-off: $> 15\\\\text{ tokens/sec}$ and $< 500\\\\text{ ms}$ STT latency achieved on Snapdragon 778G reference hardware.

### Phase 1: MVP Core Voice Loop & Local Assistant (Weeks 5–12)
- **Objective:** Production-grade end-to-end voice loop running entirely in Airplane Mode with React Native UI.
- **Key Deliverables:**
  - [ ] React Native 0.74+ architecture with TurboModule native bridge to Kotlin services.
  - [ ] Speech-To-Text module with Whisper-tiny.en streaming chunks.
  - [ ] AI Orchestrator running single-turn local conversation and streaming markdown response.
  - [ ] Android native TTS playback synchronized with token streaming.
  - [ ] Persistent conversation history in local SQLite via OP-SQLite.
  - [ ] Dynamic visual voice orb responding to audio amplitude and conversation state.
  - [ ] Explicit privacy dashboard showing 0 bytes egress and local storage metrics.

### Phase 2: Agentic Tool Execution & Device Automation (Weeks 13–20)
- **Objective:** Enable the local model to reliably invoke native Android tools with deterministic safety boundaries.
- **Key Deliverables:**
  - [ ] Grammar-constrained JSON output generation enforcing parameter schemas on small LLMs.
  - [ ] Tool Execution Sandbox supporting Tool Tier 1 (Read-only), Tier 2 (Reversible), and Tier 3 (Irreversible).
  - [ ] Interactive Confirmation Modal UI intercepting high-risk tool operations.
  - [ ] Native Android tool implementations:
    - `set_alarm(time, label)`
    - `create_calendar_event(title, start_time, duration)`
    - `get_device_status()` (battery, connectivity, storage)
    - `toggle_torch(state)`
    - `create_local_note(title, body)`
  - [ ] Undo snackbar action framework for reversible operations.

### Phase 3: Semantic Memory, Local RAG & High-Fidelity Audio (Weeks 21–28)
- **Objective:** Long-term factual memory retention and high-quality voice personality.
- **Key Deliverables:**
  - [ ] On-device vector embedding generation using `all-MiniLM-L6-v2` or `bge-micro` via ONNX Runtime Mobile.
  - [ ] Hybrid BM25 keyword + cosine vector retrieval pipeline in SQLite.
  - [ ] Memory Management UI: view, search, edit, categorize, and delete memories.
  - [ ] High-fidelity neural voice synthesis via Sherpa-ONNX / Piper offline TTS.
  - [ ] Local Document RAG: allow users to ingest local `.txt`, `.md`, and `.pdf` files into private memory.

### Phase 4: Hybrid Gateway, Extensibility & Enterprise Fleet (Weeks 29–36+)
- **Objective:** Optional cloud hybrid escalation and enterprise fleet governance.
- **Key Deliverables:**
  - [ ] Zero-data-retention BYOK gateway for optional heavy reasoning (OpenAI, Anthropic, or self-hosted Ollama).
  - [ ] 3rd-party Tool Plugin SDK for Android developers.
  - [ ] Enterprise Mobile Management (EMM/MDM) signed distribution profile.
  - [ ] Wear OS standalone companion app with local audio relay.
""")

# 1.5 User Personas & User Journeys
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
| 1.0.0 | 2026-10-29 | UX Research Group | Detailed persona archetypes, empathy maps, and end-to-end journey maps. |

---

## 1. Persona Archetypes

### Persona A: The Privacy-Conscious Executive (Elena, 44)
- **Role:** Chief Legal Officer at a multinational consultancy.
- **Context:** Carries confidential client information, NDAs, and corporate litigation strategies. Constantly travels internationally through airports and hotels.
- **Pain Points:** 
  - Strictly prohibited by corporate security policy from using cloud AI tools (ChatGPT, Siri) on work-adjacent devices.
  - Cloud assistants require constant Wi-Fi/data connections that fail in transit or pose security risks on public networks.
  - Needs rapid voice dictation for meeting summaries, contract checklists, and daily schedules without creating a cloud audit trail.
- **Primary Need:** Absolute certainty that zero audio or textual data leaves her device.

### Persona B: The Off-Grid Field Engineer (Marcus, 32)
- **Role:** Telecommunications & Infrastructure Field Technician.
- **Context:** Works on remote cellular towers, mining facilities, and offshore renewable installations with zero cellular reception.
- **Pain Points:**
  - Modern smartphones become "dumb bricks" when internet connectivity drops.
  - Needs hands-free voice calculation, unit conversions, technical troubleshooting checklists, and task tracking while wearing heavy gloves.
  - Cloud voice assistants hang indefinitely or pop up "No Internet Connection" errors.
- **Primary Need:** 100% reliable voice-to-action execution in Airplane Mode.

### Persona C: The Mobile Power User / Digital Minimalist (Kiran, 27)
- **Role:** Freelance Software Engineer & Privacy Advocate.
- **Context:** Runs custom Android ROMs (GrapheneOS / CalyxOS), uses de-Googled devices, and monitors network egress with Wireshark and NetGuard.
- **Pain Points:**
  - Resents surveillance capitalism, ad targeting, and mandatory telemetry.
  - Wants a helpful assistant that integrates with device calendars and notes, but will not accept background trackers or closed-source spyware.
- **Primary Need:** Open-source transparency, inspectable local database, single-click data shredding.

---

## 2. End-to-End User Journey Maps

### Journey 1: Elena's Confidential Travel Briefing (Offline Flight Scenario)

```mermaid
journey
    title Elena's In-Flight Offline Voice Workflow
    section Pre-Flight Boarding
      Puts phone in Airplane Mode: 5: Elena
      Launches Local Private AI: 5: Elena
      Checks Privacy Status Indicator (Green - Offline): 5: Elena
    section In-Flight Dictation & Reasoning
      Activates voice: "Summarize my key points for the upcoming acquisition meeting": 5: Elena
      Device captures audio locally via Whisper: 5: Elena
      Local LLM synthesizes response in 1.8 seconds: 5: Elena
      Elena dictates: "Remember that counter-party deadline is Friday 4 PM": 5: Elena
      AI confirms memory extraction locally: 5: Elena
    section Post-Flight Retrieval
      Elena wakes assistant at luggage carousel: 5: Elena
      Elena asks: "What was the counter-party deadline I set?": 5: Elena
      Assistant recalls memory instantly from local SQLite: 5: Elena
      Elena inspects Privacy Audit Log (0 bytes transmitted): 5: Elena
```

### Journey 2: Marcus's Hands-Free Field Task Creation (Hazardous Environment)

| Stage | User Action | System Reaction | Perceived Emotion | Fallback / Safety Mechanism |
| :--- | :--- | :--- | :--- | :--- |
| **1. Trigger** | Marcus speaks wake word "Hey Agent" while standing on a service ladder. | Wake-word engine detects keyword locally; fires distinct haptic tick and audio chime. | Relief, confidence. | If audio is too noisy, sensitivity threshold adapts dynamically. |
| **2. Command** | Marcus says: "Set a safety timer for 45 minutes and note that breaker panel 4 has corrosion." | Silero-VAD segments audio; Whisper-tiny transcribes text in 380ms; Orchestrator parses two intents. | Focused, efficient. | If transcription has low confidence, assistant asks for quick voice clarification. |
| **3. Plan** | Agent formulates two actions: 1) `set_timer(45m)`, 2) `save_note(...)`. | Intent classifier categorizes timer as Tier 2 (reversible) and note as Tier 2. | Seamless. | Schema validator enforces valid integer minutes. |
| **4. Execute** | Agent triggers native Android AlarmManager and writes note to SQLite. | Native service sets hardware alarm; TTS speaks: *"Timer set for 45 minutes, note saved."* | Total trust. | Marcus does not need to look at screen. |
| **5. Post-Action**| Marcus later views the notes screen to review field logs. | Notes screen displays timestamped markdown entries with tag `#field-corrosion`. | Satisfaction. | Data can be exported to CSV or Markdown locally. |
""")

print("Section 1 generated successfully.")
