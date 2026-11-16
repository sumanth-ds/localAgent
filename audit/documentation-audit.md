# Engineering Documentation, Specifications & Architectural Drift Audit

**Document ID**: AUDIT-DOC-001  
**Target Repository**: `e:\Freelancer\personalAssistance`  
**Application**: `local-private-ai-voice-agent` v1.0.0  
**Auditor Role**: Principal Software Architect & Systems Technical Writer  
**Date**: 2026-11-16  
**Status**: Completed & Verified  

---

## 1. Executive Summary

This documentation audit assesses the repository's documentation suite against actual codebase implementation reality. The audit analyzes technical accuracy, coverage, developer onboarding guidance, configuration instructions, and architectural drift.

The repository includes a massive documentation suite in `docs/` containing over 55 detailed markdown specifications covering product requirements, system design, AI runtimes, Android native services, and security models.

However, the audit reveals severe architectural drift and significant operational documentation gaps:
1. **Total Absence of Root `README.md`**: The repository root completely lacks a `README.md` file. Any engineer cloning the repository has no entry point for setup, build commands, or architecture overviews.
2. **Major Architectural Drift (Specs vs. Code)**:
   - **Database**: Documentation claims an "Encrypted SQLCipher Database". In reality, TypeScript persists encrypted JSON files via `expo-file-system/legacy`.
   - **Speech Engine**: Documentation claims "Whisper.cpp STT". In reality, the app uses Next-gen Kaldi Sherpa-ONNX streaming Zipformer models.
   - **Wake-Word**: Documentation specifies continuous 2-stage always-on wake-word listening. In reality, wake-word detection is permanently disabled (`isWakeDetectionRunning(): false`) in `VoiceForegroundService.kt`.
   - **Expo Go Simulation**: Documentation claims Expo Go support. In reality, custom native modules cause Expo Go to fail immediately on launch.
   - **ReAct Orchestration**: Documentation describes multi-step recursive reasoning loops. In reality, `AIOrchestrator.ts` executes only single-turn tool calls followed by hardcoded string formatting.
3. **Missing Developer Setup Instructions**: Crucial native build requirements (Android NDK r26b+, CMake, Hexagon DSP setup, and HuggingFace model download procedures) are undocumented.

---

## 2. Documentation Inventory

The project documentation is divided between top-level markdown files and a modular specification suite under `docs/`:

```text
e:\Freelancer\personalAssistance/
├── (README.md - COMPLETELY MISSING AT ROOT)
├── AGENTS.md                               ( 4.3 KB) - Mandatory operational standards and repository rules
├── AUDIT_REPORT.md                         ( 6.6 KB) - Legacy survey report
├── BACKEND_DOWNLOAD_SYSTEM.md              (10.2 KB) - Specification for hardware backends (CPU, GPU, NPU)
├── BACKGROUND_DOWNLOAD_SYSTEM.md           ( 6.1 KB) - Download service architecture notes
├── IMMEDIATE_NEXT_STEPS.md                 ( 7.2 KB) - Historical task checklist
├── IMPLEMENTATION_CHECKLIST.md             ( 8.3 KB) - Historical feature tracker
├── TESTING_GUIDE.md                        ( 9.1 KB) - Manual and automated testing instructions
└── docs/
    ├── README.md                           (20.8 KB) - Master Document Index (DOC-INDEX-000)
    ├── voice-conversation-flow.md          ( 5.5 KB) - Voice state machine sequence notes
    ├── voice-implementation-report.md      ( 7.2 KB) - Native voice integration notes
    ├── 01_product_and_business/            ( 5 files)- PRD, vision, roadmap, monetization, personas
    ├── 02_core_architecture/               ( 5 files)- Comprehensive architecture, lifecycles, state
    ├── 03_ai_engine/                       ( 8 files)- LLM runtime, prompt sanitization, ReAct loops
    ├── 04_voice_system/                    ( 7 files)- Audio capture, VAD, STT, TTS, dual-mode
    ├── 05_android_native/                  ( 5 files)- Kotlin architecture, services, permissions
    ├── 06_data_and_storage/                ( 5 files)- Database schema, encryption, migrations
    ├── 07_security_and_privacy/            ( 8 files)- Prompt injection, Keystore, zero-egress
    ├── 08_ui_ux/                           (10 files)- Screen specs, design system, voice UI, a11y
    ├── 09_apis_and_interfaces/             ( 8 files)- Bridge contracts, STT/TTS interfaces, tools
    └── 10_quality_and_operations/          (12 files)- Test strategy, CI/CD, benchmarks, GPU plan
```

---

## 3. The Root `README.md` Omission

- **Observation**: `Test-Path "README.md"` returns `False` in the repository root.
- **Problem**: In standard open-source and enterprise repositories, `README.md` serves as the primary gateway for developers, release engineers, and auditors. Its absence creates immediate friction for onboarding, build setup, and repository navigation.
- **Remediation**: Create a comprehensive root `README.md` that introduces the project, prerequisites (Node 22, JDK 17, Android SDK 35, NDK r26b), build commands, architectural summary, and links into `docs/` and `audit/`.

---

## 4. Architectural Drift Analysis (Documentation vs. Codebase Reality)

The following drift matrix compares documented technical claims against direct source code evidence:

| Architectural Domain | Documented Specification Claim | Actual Codebase Implementation Reality | Drift Severity | File & Code Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **Data Storage** | "Encrypted SQLCipher database" (`docs/README.md:40`, `docs/06_data_and_storage/01_database_architecture.md`) | Persists encrypted JSON files via `expo-file-system/legacy` (`local-conversations-v1.json`, `local-memory-v1.json`). Native SQLite in Kotlin is completely unbridged. | **P0 Critical** | `src/engine/storage/LocalConversationRepository.ts:38` vs `docs/README.md:40` |
| **Speech-to-Text (STT)** | "Full on-device Whisper.cpp STT" (`docs/README.md:38`) | Implements Next-gen Kaldi Sherpa-ONNX streaming Zipformer (`react-native-sherpa-onnx`) and Android SpeechRecognizer fallback. Whisper.cpp is nowhere in the codebase. | **P0 Critical** | `src/engine/voice/SherpaSpeechEngine.ts` vs `docs/README.md:38` |
| **Always-On Wake Word** | "Continuous low-power 2-stage wake-word listening foreground service" (`docs/04_voice_system/01_wake_word_architecture.md`) | Wake word detection is permanently disabled in code: `fun isWakeDetectionRunning(): Boolean = false`. The service only runs during active user sessions. | **P1 High** | `modules/expo-voice-service/.../VoiceForegroundService.kt:37` |
| **Expo Go Support** | "Expo Go Client (v58.0.5 - UI / Mock Simulation Mode)" (`docs/README.md:11, 34-42`) | Application cannot run in Expo Go. Launching Expo Go immediately throws fatal errors due to custom native modules (`modules/expo-agent-tools`, `modules/expo-voice-service`, `llama.rn`). | **P1 High** | `package.json:9` (`"start:expo-go": "expo start"`) |
| **Agent ReAct Loop** | "Iterative ReAct loop with multi-step tool reasoning and observation feedback" (`docs/03_ai_engine/06_agent_architecture.md`) | `AIOrchestrator.ts` executes a single tool call, then immediately formats a templated string response. It never feeds the observation back to the LLM for subsequent steps. | **P1 High** | `src/engine/orchestrator/AIOrchestrator.ts:790–832` |
| **Framework Version** | "React Native 0.76+ (New Architecture / Hermes)" (`docs/README.md:8`) | Codebase has upgraded to React Native 0.88.1 and React 19.3.0. | **P2 Medium** | `package.json:44-45` |
| **Model Catalog Seed** | "Pre-configured Sherpa Zipformer STT model downloadable from catalog" (`src/speech/models/SpeechModelCatalog.ts`) | `SpeechModelCatalog.ts` defines empty strings for download URLs and SHA-256 checksums in `SEED_CATALOG`. | **P2 Medium** | `src/speech/models/SpeechModelCatalog.ts:83–103` |

---

## 5. Missing Developer Setup & Onboarding Instructions

A developer attempting to clone and build this repository without external assistance will encounter severe undocumented hurdles:

### 5.1 Undocumented NDK & Toolchain Requirements
- **Prerequisite Omission**: Neither root documentation nor `docs/` specifies the exact required Android NDK version (`ndkVersion 26.1.10909125` / NDK r26b+). If an older NDK (e.g. r23 or r25) is used, compilation of `llama.rn`'s C++20 standard library templates (`std::span`, `std::filesystem`) fails.
- **CMake Version**: Requires CMake 3.22.1+. Not documented.

### 5.2 Snapdragon Hexagon DSP SDK Instructions
- `android/app/build.gradle` and `docs/04_voice_system/06_voice_performance_and_battery_specification.md` mention Hexagon DSP acceleration.
- However, there are no instructions on how the Hexagon shared libraries were compiled, where the Qualcomm Hexagon SDK should be installed, or how to recompile `libggml-htp-*.so` when updating `llama.cpp`.

### 5.3 Onboarding Runbook Deficiencies
- The project documentation lacks an end-to-end "Quick Start" guide:
  1. Setting up Android Studio Ladybug / Koala with SDK 35.
  2. Installing NDK r26b and CMake.
  3. Running `npm install` and `npm run typecheck`.
  4. Generating local debug keystore: `android/app/debug.keystore`.
  5. Building and running via `npx expo run:android`.

---

## 6. Actionable Documentation Remediation Plan

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   DOCUMENTATION REFACTORING ROADMAP                    │
├───────────────┬────────────────────────────────────────────────────────┤
│ Step 1        │ Author canonical root README.md containing quick start,│
│ Root README   │ architecture summary, prerequisites, and build scripts.│
├───────────────┼────────────────────────────────────────────────────────┤
│ Step 2        │ Update docs/README.md and architecture specs to reflect│
│ Drift Update  │ actual tech: Sherpa-ONNX (not Whisper.cpp) and JSON   │
│               │ file storage (not SQLCipher).                          │
├───────────────┼────────────────────────────────────────────────────────┤
│ Step 3        │ Remove misleading "Expo Go Simulation Mode" claims or  │
│ Remove Mocks  │ build comprehensive mock stubs to allow UI rendering.  │
├───────────────┼────────────────────────────────────────────────────────┤
│ Step 4        │ Document accurate Wake-Word status: explicitly state   │
│ Wake-Word Doc │ that background listening is currently stubbed.        │
├───────────────┼────────────────────────────────────────────────────────┤
│ Step 5        │ Populate download URLs and SHA-256 hashes in           │
│ Seed Catalog  │ src/speech/models/SpeechModelCatalog.ts.               │
└───────────────┴────────────────────────────────────────────────────────┘
```
