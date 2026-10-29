# Comprehensive Product Roadmap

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
  - [x] Feasibility sign-off: $> 20\text{ tokens/sec}$ and $< 450\text{ ms}$ STT latency achieved on Snapdragon 778G reference hardware.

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
