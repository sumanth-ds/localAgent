# Local Private AI Voice Agent — Architecture & Engineering Documentation Suite

**Master Document ID:** DOC-INDEX-000  
**Suite Version:** 1.0.0  
**Baseline Date:** 2026-10-29  
**Status:** Approved / Development Baseline  
**Classification:** Confidential — Product & Systems Engineering Specification  
**App Framework:** Expo SDK 58 (`expo@58.0.5`) | React Native 0.76+ (New Architecture / Hermes)  
**Target Native Engine:** Kotlin 1.9+ | Android NDK C++20 | Expo Modules API  
**Target Build Runtime:** Expo Development Build (`expo-dev-client`) | EAS Build (`npx expo run:android` mandatory)  
**Simulation Client:** Deprecated (Expo Go cannot execute custom C++ NDK / native modules; see [ADR-003](02_core_architecture/adrs/ADR-003_expo_development_builds_over_expo_go.md))

---

## 1. Executive Overview

This repository contains the complete 72-document engineering specification suite for the **Local Private AI Voice Agent for Android**. The product is a local-first, offline-default intelligent assistant executing all speech recognition, language model inference, text-to-speech synthesis, semantic memory recall, and device automation locally on physical mobile hardware.

$$\text{WAKE} \longrightarrow \text{LISTEN} \longrightarrow \text{TRANSCRIBE} \longrightarrow \text{UNDERSTAND} \longrightarrow \text{RECALL} \longrightarrow \text{REASON} \longrightarrow \text{ACT} \longrightarrow \text{SPEAK}$$

### Core Guarantees:

1. **Zero Cloud Dependencies:** 100% functionality operational in Airplane Mode.
2. **Zero Involuntary Egress:** 0 bytes of conversation, audio, or telemetry transmitted off-device.
3. **Deterministic Safety:** Bounded ReAct loops, strict JSON schema validation, and interactive touch confirmations for sensitive actions.

---

## 2. Expo SDK 58 Architecture: Development Build vs. Expo Go Client

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   EXPO SDK 58 RUNTIME ENVIRONMENT                      │
├───────────────────────────────────┬────────────────────────────────────┤
│ EXPO DEVELOPMENT BUILD (PROD)     │ EXPO GO CLIENT v58.0.5 (DEV MOCK)  │
│ `expo-dev-client` / Custom NDK    │ Sandbox Client / Pre-compiled      │
├───────────────────────────────────┼────────────────────────────────────┤
│ • Full on-device C++ llama.cpp    │ • UI/UX prototyping & layout design│
│ • Full on-device Sherpa-ONNX STT  │ • State machine & navigation test  │
│ • Low-level AudioRecord & VAD     │ • Mocked AI & STT responses        │
│ • Android Foreground Service      │ • Optional BYOK / FastAPI testing  │
│ • Embedded SQLite database        │ • Displays 'Simulation Mode' banner│
│ • Native Android OS Tool execution│ • CANNOT run custom C++ NDK code   │
└───────────────────────────────────┴────────────────────────────────────┘
```

1. **Expo Development Build (`expo-dev-client`) — Mandatory Production Target:**
   Running on-device LLMs (`llama.cpp`) and continuous microphone foreground services requires a custom development build with Android OS-level service declarations. The app uses `llama.rn` as its single LLM integration and the shared **Expo Modules** (`modules/expo-voice-service`, `modules/expo-agent-tools`) for native device capabilities.

### Android GPU/NPU backend selection

The GGUF runtime uses the CPU backend and any GPU/Hexagon backends supplied by the selected `llama.rn` build; it does not integrate Qualcomm QNN / AI Engine Direct. The app reads CPU vector features from Android and only reports an accelerator active after the native runtime confirms model-layer offload. Unsupported devices, model/backend incompatibility, and allocation failures fall back to CPU. Ordinary Android builds reuse published native binaries so application/UI changes do not force a full llama.cpp source build.

The Realme RMX3312's Adreno 660 is below llama.rn's currently documented/tested Adreno 700+ range. Its current app build does not provide a verified GPU backend for LLM inference, so it must continue to report CPU unless a later native build confirms actual layer offload. A physical GPU is not evidence that the bundled runtime can use it.

Hexagon HTP acceleration is experimental and depends on a supported Snapdragon SoC and packaged HTP runtime libraries. A build message that the Hexagon SDK is missing means an SDK-based source build cannot compile HTP support in that environment; it does not by itself prove whether a prebuilt GPU/HTP backend was packaged or activated. Check the reported active backend after model initialization rather than inferring acceleration from the phone's chipset.

Model generation settings include Auto/On/Off reasoning modes. Reasoning-capable runtimes may use internal reasoning, but `<think>` content and other control-token artifacts are filtered from streamed and saved chat replies.

### Local AI runtime boundaries

`LocalAIRuntime` is the architectural boundary for independent on-device capabilities, not a single runtime that makes every modality share one accelerator:

```text
LocalAIRuntime
├── LLMRuntime       NativeLlamaRuntime → detected GPU/NPU, then CPU fallback
├── SpeechRuntime    NativeSpeechEngine / ExpoVoiceService
├── VisionRuntime    DocumentTextExtractor / local OCR
├── EmbeddingRuntime Not currently backed by a dedicated embedding model
├── TTSRuntime       LocalTTSEngine / NativeSpeechEngine
└── KWSRuntime       WakeWordEngine / native voice service
```

Only the LLM backend is currently reported in chat, and it is recorded after a successful model inference. Speech, OCR, TTS, and wake-word capability or acceleration must be detected and displayed independently; an LLM GPU result does not imply that another modality uses the GPU. Conversation memory currently uses local relevance matching rather than a dedicated embedding runtime. Qualcomm QNN / AI Engine Direct is not integrated into the GGUF runtime. Each offered model has a pinned SHA-256 checksum; downloaded GGUFs are checked for format, minimum size, and checksum before installation and again before loading. GGUF model files are downloaded on demand to private app storage and are not copied from the repository's `models/` or `scratch/` folders into Android assets.

Android reports thermal state, battery level, charging, and power-saver state to the runtime. Warm devices, low battery, and power-saver conditions reduce thread/context/output limits; critical thermal states stop inference. Backend benchmarks pause during inference, moderate-or-higher thermal states, battery saver, or low battery. Native runtime code is packaged with the signed application; the app does not download or execute arbitrary native components. The Android release workflow audits the measured AAB baseline by native libraries, resources, DEX, assets, models, optional components, and other bundle contents, and fails on unapproved model or component additions and size regressions.

2. **Expo Go Client — Deprecated for Execution (Mock Prototyping Only):**
   Expo Go does not permit arbitrary native C++ shared libraries or custom foreground microphone services (`llama.rn`, `modules/expo-voice-service`, `modules/expo-agent-tools`). When opened in Expo Go, the application detects `Constants.appOwnership === AppOwnership.Expo` and engages **Mock Simulation Mode** for static layout review only. Full local AI execution strictly requires `expo-dev-client` via `npx expo run:android` (see [ADR-003](02_core_architecture/adrs/ADR-003_expo_development_builds_over_expo_go.md)).

---

## 3. Documentation Architecture & Versioning Standard

All documents follow Semantic Versioning (`MAJOR.MINOR.PATCH`):

- `1.0.0`: Baseline engineering design approved for development.
- `1.x.x`: Backward-compatible technical refinements and performance tunings.
- `2.0.0`: Major architectural paradigm shifts.

Every document adheres to a standardized **Document Control Header** containing Document ID, Version, Status, Target Platform, and an immutable Revision History table.

---

## 4. Master Document Catalog

### Section 1: Product & Business

| Document ID    | Specification Title                 | File Link                                                                                              | Status   | Version |
| :------------- | :---------------------------------- | :----------------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-PROD-001` | Product Requirements Document (PRD) | [01_prd.md](01_product_and_business/01_prd.md)                                                         | Approved | 1.0.0   |
| `DOC-PROD-002` | Product Vision & Strategy           | [02_product_vision_and_strategy.md](01_product_and_business/02_product_vision_and_strategy.md)         | Approved | 1.0.0   |
| `DOC-PROD-003` | Business Model & Monetization       | [03_business_model_and_monetization.md](01_product_and_business/03_business_model_and_monetization.md) | Approved | 1.0.0   |
| `DOC-PROD-004` | Product Roadmap                     | [04_product_roadmap.md](01_product_and_business/04_product_roadmap.md)                                 | Approved | 1.0.0   |
| `DOC-PROD-005` | User Personas & User Journeys       | [05_user_personas_and_user_journeys.md](01_product_and_business/05_user_personas_and_user_journeys.md) | Approved | 1.0.0   |

---

### Section 2: Core Architecture

| Document ID    | Specification Title                   | File Link                                                                                                           | Status           | Version |
| :------------- | :------------------------------------ | :------------------------------------------------------------------------------------------------------------------ | :--------------- | :------ |
| `DOC-ARCH-001` | System Architecture                   | [01_system_architecture.md](02_core_architecture/01_system_architecture.md)                                         | Approved         | 1.0.0   |
| `DOC-ARCH-002` | Module Architecture                   | [02_module_architecture.md](02_core_architecture/02_module_architecture.md)                                         | Approved         | 1.0.0   |
| `DOC-ARCH-003` | Application Lifecycle Architecture    | [03_application_lifecycle_architecture.md](02_core_architecture/03_application_lifecycle_architecture.md)           | Approved         | 1.0.0   |
| `DOC-ARCH-004` | Event & State Management Architecture | [04_event_and_state_management_architecture.md](02_core_architecture/04_event_and_state_management_architecture.md) | Approved         | 1.0.0   |
| `DOC-ARCH-005` | Configuration Management              | [05_configuration_management.md](02_core_architecture/05_configuration_management.md)                               | Approved         | 1.0.0   |
| `DOC-ADR-000`  | Architecture Decision Records (ADRs)  | [adrs/README.md](02_core_architecture/adrs/README.md)                                                               | Living Directory | 1.0.0   |

---

### Section 3: AI Engine

| Document ID  | Specification Title           | File Link                                                                               | Status   | Version |
| :----------- | :---------------------------- | :-------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-AI-001` | AI/LLM Architecture           | [01_ai_llm_architecture.md](03_ai_engine/01_ai_llm_architecture.md)                     | Approved | 1.0.0   |
| `DOC-AI-002` | Model Runtime Specification   | [02_model_runtime_specification.md](03_ai_engine/02_model_runtime_specification.md)     | Approved | 1.0.0   |
| `DOC-AI-003` | Model Manager Specification   | [03_model_manager_specification.md](03_ai_engine/03_model_manager_specification.md)     | Approved | 1.0.0   |
| `DOC-AI-004` | Prompt & Context Management   | [04_prompt_and_context_management.md](03_ai_engine/04_prompt_and_context_management.md) | Approved | 1.0.0   |
| `DOC-AI-005` | AI Orchestrator Specification | [05_ai_orchestrator_specification.md](03_ai_engine/05_ai_orchestrator_specification.md) | Approved | 1.0.0   |
| `DOC-AI-006` | Agent Architecture            | [06_agent_architecture.md](03_ai_engine/06_agent_architecture.md)                       | Approved | 1.0.0   |
| `DOC-AI-007` | Memory Architecture           | [07_memory_architecture.md](03_ai_engine/07_memory_architecture.md)                     | Approved | 1.0.0   |
| `DOC-AI-008` | Tool-Calling Architecture     | [08_tool_calling_architecture.md](03_ai_engine/08_tool_calling_architecture.md)         | Approved | 1.0.0   |

---

### Section 4: Voice System

| Document ID     | Specification Title                       | File Link                                                                                                              | Status   | Version |
| :-------------- | :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-VOICE-001` | Wake-Word Architecture                    | [01_wake_word_architecture.md](04_voice_system/01_wake_word_architecture.md)                                           | Approved | 1.0.0   |
| `DOC-VOICE-002` | Audio Pipeline Specification              | [02_audio_pipeline_specification.md](04_voice_system/02_audio_pipeline_specification.md)                               | Approved | 1.0.0   |
| `DOC-VOICE-003` | Local STT Specification                   | [03_local_stt_specification.md](04_voice_system/03_local_stt_specification.md)                                         | Approved | 1.0.0   |
| `DOC-VOICE-004` | Local TTS Specification                   | [04_local_tts_specification.md](04_voice_system/04_local_tts_specification.md)                                         | Approved | 1.0.0   |
| `DOC-VOICE-005` | Voice Conversation State Machine          | [05_voice_conversation_state_machine.md](04_voice_system/05_voice_conversation_state_machine.md)                       | Approved | 1.0.0   |
| `DOC-VOICE-006` | Voice Performance & Battery Specification | [06_voice_performance_and_battery_specification.md](04_voice_system/06_voice_performance_and_battery_specification.md) | Approved | 1.0.0   |

---

### Section 5: Android Native

| Document ID   | Specification Title                  | File Link                                                                                            | Status   | Version |
| :------------ | :----------------------------------- | :--------------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-NAT-001` | Kotlin Native Architecture           | [01_kotlin_native_architecture.md](05_android_native/01_kotlin_native_architecture.md)               | Approved | 1.0.0   |
| `DOC-NAT-002` | Android Service Architecture         | [02_android_service_architecture.md](05_android_native/02_android_service_architecture.md)           | Approved | 1.0.0   |
| `DOC-NAT-003` | Permission Architecture              | [03_permission_architecture.md](05_android_native/03_permission_architecture.md)                     | Approved | 1.0.0   |
| `DOC-NAT-004` | Background Execution Architecture    | [04_background_execution_architecture.md](05_android_native/04_background_execution_architecture.md) | Approved | 1.0.0   |
| `DOC-NAT-005` | Device Capability Detection          | [05_device_capability_detection.md](05_android_native/05_device_capability_detection.md)             | Approved | 1.0.0   |
| `DOC-NAT-006` | Android Tool Integration             | [06_android_tool_integration.md](05_android_native/06_android_tool_integration.md)                   | Approved | 1.0.0   |
| `DOC-NAT-007` | In-App Update & Release APK Delivery | [07_app_update_and_apk_delivery.md](05_android_native/07_app_update_and_apk_delivery.md)             | Approved | 1.0.0   |

---

### Section 6: Data

| Document ID    | Specification Title                  | File Link                                                                                            | Status   | Version |
| :------------- | :----------------------------------- | :--------------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-DATA-001` | Database Design                      | [01_database_design.md](06_data/01_database_design.md)                                               | Approved | 1.0.0   |
| `DOC-DATA-002` | Local Storage Specification          | [02_local_storage_specification.md](06_data/02_local_storage_specification.md)                       | Approved | 1.0.0   |
| `DOC-DATA-003` | Memory Data Model                    | [03_memory_data_model.md](06_data/03_memory_data_model.md)                                           | Approved | 1.0.0   |
| `DOC-DATA-004` | Conversation Data Model              | [04_conversation_data_model.md](06_data/04_conversation_data_model.md)                               | Approved | 1.0.0   |
| `DOC-DATA-005` | Model Storage Specification          | [05_model_storage_specification.md](06_data/05_model_storage_specification.md)                       | Approved | 1.0.0   |
| `DOC-DATA-006` | Backup & Recovery Specification      | [06_backup_and_recovery_specification.md](06_data/06_backup_and_recovery_specification.md)           | Approved | 1.0.0   |
| `DOC-DATA-007` | Data Export & Deletion Specification | [07_data_export_and_deletion_specification.md](06_data/07_data_export_and_deletion_specification.md) | Approved | 1.0.0   |

---

### Section 7: Security & Privacy

| Document ID   | Specification Title             | File Link                                                                                              | Status   | Version |
| :------------ | :------------------------------ | :----------------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-SEC-001` | Security Architecture           | [01_security_architecture.md](07_security_and_privacy/01_security_architecture.md)                     | Approved | 1.0.0   |
| `DOC-SEC-002` | Privacy Architecture            | [02_privacy_architecture.md](07_security_and_privacy/02_privacy_architecture.md)                       | Approved | 1.0.0   |
| `DOC-SEC-003` | Threat Model                    | [03_threat_model.md](07_security_and_privacy/03_threat_model.md)                                       | Approved | 1.0.0   |
| `DOC-SEC-004` | Tool Security Model             | [04_tool_security_model.md](07_security_and_privacy/04_tool_security_model.md)                         | Approved | 1.0.0   |
| `DOC-SEC-005` | Prompt Injection Protection     | [05_prompt_injection_protection.md](07_security_and_privacy/05_prompt_injection_protection.md)         | Approved | 1.0.0   |
| `DOC-SEC-006` | Encryption & Secure Storage     | [06_encryption_and_secure_storage.md](07_security_and_privacy/06_encryption_and_secure_storage.md)     | Approved | 1.0.0   |
| `DOC-SEC-007` | Privacy Dashboard Specification | [07_privacy_dashboard_specification.md](07_security_and_privacy/07_privacy_dashboard_specification.md) | Approved | 1.0.0   |

---

### Section 8: UI/UX

| Document ID  | Specification Title          | File Link                                                                             | Status   | Version |
| :----------- | :--------------------------- | :------------------------------------------------------------------------------------ | :------- | :------ |
| `DOC-UI-001` | UI/UX Design Documentation   | [01_ui_ux_design_documentation.md](08_ui_ux/01_ui_ux_design_documentation.md)         | Approved | 1.0.0   |
| `DOC-UI-002` | Design System                | [02_design_system.md](08_ui_ux/02_design_system.md)                                   | Approved | 1.0.0   |
| `DOC-UI-003` | Screen Specifications        | [03_screen_specifications.md](08_ui_ux/03_screen_specifications.md)                   | Approved | 1.0.0   |
| `DOC-UI-004` | Voice UI Specification       | [04_voice_ui_specification.md](08_ui_ux/04_voice_ui_specification.md)                 | Approved | 1.0.0   |
| `DOC-UI-005` | Conversation UI              | [05_conversation_ui.md](08_ui_ux/05_conversation_ui.md)                               | Approved | 1.0.0   |
| `DOC-UI-006` | Memory UI                    | [06_memory_ui.md](08_ui_ux/06_memory_ui.md)                                           | Approved | 1.0.0   |
| `DOC-UI-007` | Model Manager UI             | [07_model_manager_ui.md](08_ui_ux/07_model_manager_ui.md)                             | Approved | 1.0.0   |
| `DOC-UI-008` | Agent Activity UI            | [08_agent_activity_ui.md](08_ui_ux/08_agent_activity_ui.md)                           | Approved | 1.0.0   |
| `DOC-UI-009` | Permission & Confirmation UI | [09_permission_and_confirmation_ui.md](08_ui_ux/09_permission_and_confirmation_ui.md) | Approved | 1.0.0   |
| `DOC-UI-010` | Onboarding                   | [10_onboarding.md](08_ui_ux/10_onboarding.md)                                         | Approved | 1.0.0   |

---

### Section 9: APIs & Interfaces

| Document ID   | Specification Title          | File Link                                                                                       | Status   | Version |
| :------------ | :--------------------------- | :---------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-API-001` | Internal Service Contracts   | [01_internal_service_contracts.md](09_apis_and_interfaces/01_internal_service_contracts.md)     | Approved | 1.0.0   |
| `DOC-API-002` | Native Bridge Contracts      | [02_native_bridge_contracts.md](09_apis_and_interfaces/02_native_bridge_contracts.md)           | Approved | 1.0.0   |
| `DOC-API-003` | AI Runtime Interface         | [03_ai_runtime_interface.md](09_apis_and_interfaces/03_ai_runtime_interface.md)                 | Approved | 1.0.0   |
| `DOC-API-004` | STT Interface                | [04_stt_interface.md](09_apis_and_interfaces/04_stt_interface.md)                               | Approved | 1.0.0   |
| `DOC-API-005` | TTS Interface                | [05_tts_interface.md](09_apis_and_interfaces/05_tts_interface.md)                               | Approved | 1.0.0   |
| `DOC-API-006` | Tool Interface               | [06_tool_interface.md](09_apis_and_interfaces/06_tool_interface.md)                             | Approved | 1.0.0   |
| `DOC-API-007` | Memory Interface             | [07_memory_interface.md](09_apis_and_interfaces/07_memory_interface.md)                         | Approved | 1.0.0   |
| `DOC-API-008` | Future FastAPI API Contracts | [08_future_fastapi_api_contracts.md](09_apis_and_interfaces/08_future_fastapi_api_contracts.md) | Approved | 1.0.0   |

---

### Section 10: Quality & Operations

| Document ID   | Specification Title                        | File Link                                                                                              | Status   | Version |
| :------------ | :----------------------------------------- | :----------------------------------------------------------------------------------------------------- | :------- | :------ |
| `DOC-OPS-001` | Test Strategy                              | [01_test_strategy.md](10_quality_and_operations/01_test_strategy.md)                                   | Approved | 1.0.0   |
| `DOC-OPS-002` | Unit Testing Specification                 | [02_unit_testing_specification.md](10_quality_and_operations/02_unit_testing_specification.md)         | Approved | 1.0.0   |
| `DOC-OPS-003` | Integration Testing                        | [03_integration_testing.md](10_quality_and_operations/03_integration_testing.md)                       | Approved | 1.0.0   |
| `DOC-OPS-004` | AI Evaluation Framework                    | [04_ai_evaluation_framework.md](10_quality_and_operations/04_ai_evaluation_framework.md)               | Approved | 1.0.0   |
| `DOC-OPS-005` | Device Compatibility Matrix                | [05_device_compatibility_matrix.md](10_quality_and_operations/05_device_compatibility_matrix.md)       | Approved | 1.0.0   |
| `DOC-OPS-006` | Performance Benchmarking                   | [06_performance_benchmarking.md](10_quality_and_operations/06_performance_benchmarking.md)             | Approved | 1.0.0   |
| `DOC-OPS-007` | Security Testing                           | [07_security_testing.md](10_quality_and_operations/07_security_testing.md)                             | Approved | 1.0.0   |
| `DOC-OPS-008` | Battery/Thermal Testing                    | [08_battery_thermal_testing.md](10_quality_and_operations/08_battery_thermal_testing.md)               | Approved | 1.0.0   |
| `DOC-OPS-009` | Release & Deployment Runbook               | [09_release_and_deployment_runbook.md](10_quality_and_operations/09_release_and_deployment_runbook.md) | Approved | 1.0.0   |
| `DOC-OPS-010` | Monitoring & Crash Reporting               | [10_monitoring_and_crash_reporting.md](10_quality_and_operations/10_monitoring_and_crash_reporting.md) | Approved | 1.0.0   |
| `DOC-OPS-011` | Production CI/CD Pipeline                  | [11_production_ci_cd_pipeline.md](10_quality_and_operations/11_production_ci_cd_pipeline.md)           | Approved | 1.0.0   |
| `DOC-OPS-012` | Android Build Size & GPU Acceleration Plan | [12_android_build_size_gpu_plan.md](10_quality_and_operations/12_android_build_size_gpu_plan.md)       | Approved | 1.0.0   |
| `DOC-OPS-013` | Developer Onboarding & Native Setup Guide  | [developer_setup_guide.md](10_quality_and_operations/developer_setup_guide.md)                         | Approved | 1.0.0   |
