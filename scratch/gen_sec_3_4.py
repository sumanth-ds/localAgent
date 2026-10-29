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
# SECTION 3: AI ENGINE
# ==============================================================================

write_doc("docs/03_ai_engine/01_ai_llm_architecture.md", """# AI & LLM Engine Architecture Specification

**Document ID:** DOC-AI-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Systems & LLM Architecture Team  
**Classification:** Core AI Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-local-ai` Expo Module (C++20 NDK)  
**Target Platform:** ARM64 Android (NEON, OpenCL, Vulkan, NNAPI)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | AI Systems Group | Comprehensive on-device LLM architecture, memory budgeting, token streaming via Expo Modules API. |

---

## 1. High-Level AI Engine Architecture

The on-device AI Engine executes distilled, quantized large language models locally on ARM64 mobile hardware.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        AI ENGINE TOPOLOGY                              │
├────────────────────────────────────────────────────────────────────────┤
│ 1. CONTEXT BUILDER & COMPACTION PIPELINE (TypeScript / Hermes)         │
│    • System Instructions  • Working Memory (BM25 + Cosine)             │
│    • Rolling Conversation History  • Schema Definitions                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Tokenized Context Prompt
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. EXPO MODULE C++ INFERENCE RUNTIME (`expo-local-ai` / llama.cpp)     │
│    • Dynamic Weight Paging (mmap)  • KV-Cache Manager (FP16/Q8_0)      │
│    • ARM NEON SIMD Matrix Kernels  • GPU Compute Pipeline (OpenCL)    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Raw Logits & Token Sampler
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 3. GRAMMAR CONSTRAINED DECODER & TOKEN EMITTER                         │
│    • GBNF Grammar Engine (forces valid JSON for Tool Calls)            │
│    • Temperature (0.2) + Top-P (0.95) + Repetition Penalty (1.1)       │
│    • Real-Time Asynchronous JSI Streaming Token Dispatcher             │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Streamed Tokens
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 4. AI ORCHESTRATOR & AGENT SUPERVISOR                                  │
│    • Final Answer Parser  • Tool Call Extractor  • Iteration Watchdog  │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. On-Device Model Selection & Resource Budgeting

| Model Variant | Parameter Size | Quantization | Model File Size | KV-Cache RAM (2048 ctx) | Peak Inference RAM | Tokens/Sec (SD 778G) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Qwen2.5-0.5B-Instruct** | 490M | Q4_K_M | 390 MB | ~110 MB | ~620 MB | 26 - 32 tok/s |
| **SmolLM2-360M-Instruct** | 360M | Q4_K_M | 280 MB | ~85 MB | ~480 MB | 34 - 42 tok/s |
| **Llama-3.2-1B-Instruct**  | 1.23B | Q4_K_M | 850 MB | ~220 MB | ~1,350 MB | 14 - 18 tok/s |
| **SmolLM2-1.7B-Instruct** | 1.71B | Q4_0 | 1,020 MB | ~260 MB | ~1,580 MB | 10 - 13 tok/s |
""")

write_doc("docs/03_ai_engine/02_model_runtime_specification.md", """# Model Runtime Specification

**Document ID:** DOC-AI-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Systems & Embedded Runtime Engineer  
**Classification:** Runtime Implementation Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-local-ai` Expo Module  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Embedded Runtime Group | C++ runtime JNI wrapper in Expo Modules API, mmap configuration, quantization formats. |

---

## 1. Expo Module C++ Engine Architecture (`expo-local-ai`)

The runtime encapsulates `llama.cpp` compiled as an Android Shared Object inside the `modules/expo-local-ai/android/` CMake build tree.

```kotlin
// ExpoLocalAiModule.kt
package expo.modules.localai

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoLocalAiModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("ExpoLocalAi")

        AsyncFunction("loadModel") { modelPath: String, contextSize: Int, threads: Int ->
            LlamaNativeBridge.initModel(modelPath, threads, contextSize)
        }

        AsyncFunction("unloadModel") {
            LlamaNativeBridge.freeModel()
        }

        Function("cancelGeneration") {
            LlamaNativeBridge.requestCancel()
        }
    }
}
```
""")

write_doc("docs/03_ai_engine/03_model_manager_specification.md", """# Model Manager Specification

**Document ID:** DOC-AI-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Storage & Platform Systems Team  
**Classification:** Model Lifecycle Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Model Platform Group | Model discovery, SHA256 integrity verification, storage layout, and atomic swapping. |

---

## 1. Model Lifecycle & Storage Layout

Models are stored within internal, sandboxed app storage under `/data/user/0/com.localagent/files/models/`.

```text
/data/user/0/com.localagent/files/models/
├── manifest.json                           # Model catalog & local installation registry
├── active_model.link -> qwen2.5-0.5b/       # Symlink to active model directory
├── qwen2.5-0.5b/
│   ├── model.gguf                          # Quantized model weights (SHA-256 verified)
│   ├── config.json                         # Context length, stop tokens, chat template
│   └── checksum.sha256                     # Cryptographic signature
└── smollm2-360m/
    ├── model.gguf
    ├── config.json
    └── checksum.sha256
```
""")

write_doc("docs/03_ai_engine/04_prompt_and_context_management.md", """# Prompt & Context Window Management

**Document ID:** DOC-AI-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Prompt Engineering & Context Systems Architect  
**Classification:** Prompt Engineering Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Prompt Systems Group | Token allocation budgets, ChatML formatting, and dynamic context compaction rules. |

---

## 1. Context Window Budget Allocation (2048 Tokens Total)

```text
┌────────────────────────────────────────────────────────────────────────┐
│               2048-TOKEN CONTEXT BUDGET PARTITIONING                   │
├─────────────────┬──────────────────┬─────────────────┬─────────────────┤
│ 1. System Prompt│ 2. Retrieved     │ 3. Rolling Turn │ 4. Generation   │
│    & Tool Schema│    Long-Term Mem │    History      │    Headroom     │
│    (450 Tokens) │    (350 Tokens)  │    (750 Tokens) │    (498 Tokens) │
│    22% of total │    17% of total  │    37% of total │    24% of total │
└─────────────────┴──────────────────┴─────────────────┴─────────────────┘
```
""")

write_doc("docs/03_ai_engine/05_ai_orchestrator_specification.md", """# AI Orchestrator Specification

**Document ID:** DOC-AI-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Orchestration & Systems Group  
**Classification:** Core Logic Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Orchestration Group | Orchestrator state machine, intent parsing, ReAct loop execution, and error boundaries. |

---

## 1. Intent Parsing & Routing Architecture

```mermaid
flowchart TD
    Input[Transcribed User Input] --> PreFilter{Fast Regex Rule Match?}
    PreFilter -- Yes (e.g. 'Stop', 'Flashlight on') --> DirectTool[Direct Native Execution]
    PreFilter -- No --> BuildPrompt[Assemble Context & Memory]
    BuildPrompt --> LLM[Local LLM Stream via expo-local-ai]
    LLM --> JSONCheck{Is JSON Tool Call?}
    JSONCheck -- Yes --> Validate[Validate Schema with Zod]
    Validate -- Valid --> Sandbox[Execute Tool in Expo Module Sandbox]
    Validate -- Invalid --> Correction[Re-prompt with Error]
    Sandbox --> ToolResult[Obtain Execution Result]
    ToolResult --> FollowUpLLM[LLM Synthesizes Natural Voice Answer]
    JSONCheck -- No --> StreamTTS[Stream Markdown to UI & TTS]
```
""")

write_doc("docs/03_ai_engine/06_agent_architecture.md", """# Agent Architecture & Reasoning Loops

**Document ID:** DOC-AI-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Agent Systems Engineer  
**Classification:** Agent Design Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Agent Systems Group | Multi-turn ReAct reasoning, step-by-step reflection, and tool result integration. |

---

## 1. The Mobile ReAct Pattern

```text
Thought: Evaluate user requirement and check available tools.
Action: Emit JSON tool payload.
Observation: Receive tool execution result from Android OS.
Thought: Synthesize user-facing response.
Final Answer: Speak and display natural language result.
```
""")

write_doc("docs/03_ai_engine/07_memory_architecture.md", """# Memory Subsystem Architecture

**Document ID:** DOC-AI-007  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Data & Information Retrieval Architect  
**Classification:** Memory Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Information Retrieval Group | Hybrid BM25 keyword + vector semantic memory architecture, embedding models, and eviction policies. |

---

## 1. Hybrid Retrieval Pipeline (BM25 + Cosine Vector Search)

$$\\text{Hybrid Score} = \\alpha \\times \\text{Score}_{\\text{BM25}} + (1 - \\alpha) \\times \\text{CosineSimilarity}(\\vec{q}, \\vec{d})$$
where $\\alpha = 0.40$.
""")

write_doc("docs/03_ai_engine/08_tool_calling_architecture.md", """# Tool-Calling & Grammar-Constrained Decoding

**Document ID:** DOC-AI-008  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Safety & Compilers Engineer  
**Classification:** Tool Execution Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | AI Safety Group | GBNF grammars, JSON schema enforcement, parameter sanitization, and dispatch interfaces. |

---

## 1. GBNF Grammar-Constrained Decoding

The C++ engine enforces a GBNF Grammar to mathematically prevent malformed JSON. All payloads are then validated with Zod before execution.
""")

# ==============================================================================
# SECTION 4: VOICE SYSTEM
# ==============================================================================

write_doc("docs/04_voice_system/01_wake_word_architecture.md", """# Wake-Word Architecture & Keyword Spotting Specification

**Document ID:** DOC-VOICE-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Audio DSP & Keyword Spotting Engineer  
**Classification:** Voice Systems Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-voice-service` Module  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio Systems Group | Formal specification of low-power continuous keyword spotting, circular buffering, and Android power compliance. |

---

## 1. High-Level Keyword Spotting Pipeline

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
""")

write_doc("docs/04_voice_system/02_audio_pipeline_specification.md", """# Audio Pipeline Specification

**Document ID:** DOC-VOICE-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Digital Signal Processing (DSP) Team  
**Classification:** Audio Subsystem Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio DSP Group | AudioRecord configuration, acoustic front-end (AEC, AGC, NS), and Silero-VAD integration. |

---

## 1. Acoustic Front-End Architecture

```text
Microphone
    ↓
Android AudioRecord (VOICE_RECOGNITION audio source)
    ↓
Android AcousticEchoCanceler (AEC) & NoiseSuppressor (NS)
    ↓
16kHz, 16-bit Mono Linear PCM Stream
    ↓
Silero-VAD Engine (Voice Activity Detection)
    ├── Speech Start Detected: Begin Recording Utterance
    └── Speech Silence (End-point > 450ms): Close Utterance & Dispatch to STT
```
""")

write_doc("docs/04_voice_system/03_local_stt_specification.md", """# Local Speech-to-Text (STT) Specification

**Document ID:** DOC-VOICE-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Recognition Systems Engineer  
**Classification:** STT Specification  
**Engines:** Whisper.cpp / Sherpa-ONNX  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Speech Technology Group | Whisper.cpp integration, streaming audio decoding, and Word Error Rate (WER) targets. |

---

## 1. Engine Comparison & Deployment Strategy

| Engine Variant | Weight Size | RAM Footprint | RTF (Real-Time Factor) | Clean WER | Background Noise WER |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Whisper-tiny.en (Q5_1)** | 42 MB | ~110 MB | 0.18 (5.5x faster than real-time)| ~9.2% | ~14.8% |
| **Whisper-base.en (Q5_1)** | 85 MB | ~195 MB | 0.38 (2.6x faster than real-time)| ~6.8% | ~11.1% |
| **Sherpa-ONNX Zipformer**  | 65 MB | ~140 MB | 0.12 (8.3x faster than real-time)| ~8.4% | ~13.5% |
""")

write_doc("docs/04_voice_system/04_local_tts_specification.md", """# Local Text-to-Speech (TTS) Specification

**Document ID:** DOC-VOICE-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Synthesis & Audio Systems Engineer  
**Classification:** TTS Specification  
**Engines:** Android TextToSpeech API / Piper Neural Offline TTS  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Audio Systems Group | Dual-engine synthesis, sentence streaming chunker, and AudioTrack playback queue. |

---

## 1. Sentence-Piped Low-Latency Playback

$$\\text{Perceived Audio Latency} \\le \\text{Time-To-First-Sentence} + \\text{TTS Chunk Synthesis Time} \\approx 450\\text{ ms} + 180\\text{ ms} = 630\\text{ ms}$$
""")

write_doc("docs/04_voice_system/05_voice_conversation_state_machine.md", """# Voice Conversation State Machine

**Document ID:** DOC-VOICE-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** State Systems & UX Flow Engineer  
**Classification:** Formal State Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | UX & State Systems Group | Formal FSM transition matrix, state definitions, barge-in protocol, and error recovery. |

---

## 1. Finite State Machine (FSM) Diagram

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> LISTENING: Wake Word / Touch Mic
    LISTENING --> TRANSCRIBING: VAD Silence Endpoint
    TRANSCRIBING --> THINKING: Text Transcribed
    THINKING --> EXECUTING_TOOL: Tool JSON Emitted
    EXECUTING_TOOL --> THINKING: Tool Result Received
    THINKING --> SPEAKING: Token Stream Ready
    SPEAKING --> LISTENING: Follow-up Turn Expected
    SPEAKING --> IDLE: Turn Completed
    
    SPEAKING --> LISTENING: User Barge-In (Speaks)
    LISTENING --> IDLE: Inactivity Timeout (5s)
    THINKING --> ERROR: Execution Timeout (6s)
    ERROR --> IDLE: Error Spoken
```
""")

write_doc("docs/04_voice_system/06_voice_performance_and_battery_specification.md", """# Voice Performance & Battery Specification

**Document ID:** DOC-VOICE-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Performance & Power Engineering Group  
**Classification:** Performance Benchmark Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Performance & Power Group | Latency budgets, power profiling thresholds, and thermal governor mitigation. |

---

## 1. Strict Latency Budgets (Perceived Latency < 1.2s)

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   TOTAL VOICE TURN LATENCY BUDGET                      │
├──────────────────────┬──────────────────────┬──────────────────────────┤
│ STAGE                │ BUDGET ALLOCATION    │ MEASUREMENT POINT        │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ VAD Endpointing      │ 350 - 450 ms         │ Silence to STT trigger   │
│ Whisper STT Decode   │ 280 - 400 ms         │ Audio array to Text      │
│ Memory Retrieval     │ 25 - 45 ms           │ Hybrid search query      │
│ LLM Time-To-First-Tok│ 250 - 350 ms         │ Prompt submit to Token 1 │
│ TTS First Chunk Synt │ 150 - 220 ms         │ First sentence to Audio  │
├──────────────────────┼──────────────────────┼──────────────────────────┤
│ TOTAL PERCEIVED TIME │ 1,055 - 1,465 ms     │ User stops speaking to   │
│                      │                      │ first audible speaker out│
└──────────────────────┴──────────────────────┴──────────────────────────┘
```
""")

print("Sections 3 & 4 written successfully.")
