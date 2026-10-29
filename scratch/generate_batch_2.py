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
# SECTION 3: AI ENGINE
# ==============================================================================

# 3.1 AI/LLM Architecture
write_doc("docs/03_ai_engine/01_ai_llm_architecture.md", """# AI & LLM Engine Architecture Specification

**Document ID:** DOC-AI-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Systems & LLM Architecture Team  
**Classification:** Core AI Specification  
**Target Platform:** ARM64 Android (NEON, OpenCL, Vulkan, NNAPI)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | AI Systems Group | Comprehensive on-device LLM architecture, memory budgeting, token streaming, and execution pipelines. |

---

## 1. High-Level AI Engine Architecture

The on-device AI Engine executes distilled, quantized large language models locally on ARM64 mobile hardware. The engine is isolated from network access and direct filesystem modification, operating purely as a stream-oriented reasoning transform.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        AI ENGINE TOPOLOGY                              │
├────────────────────────────────────────────────────────────────────────┤
│ 1. CONTEXT BUILDER & COMPACTION PIPELINE                               │
│    • System Instructions  • Working Memory (BM25 + Cosine)             │
│    • Rolling Conversation History  • Schema Definitions                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Tokenized Context Prompt
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ 2. C++ EMBEDDED INFERENCE RUNTIME (llama.cpp / ExecuTorch)             │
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

### Reference Recommendation:
- **Baseline Default:** `Qwen2.5-0.5B-Instruct` (Q4_K_M). Exceptional parameter efficiency, strong multilingual tokens, robust JSON schema following, sub-400ms time-to-first-token.
- **Low-Memory Fallback (<4GB RAM devices):** `SmolLM2-360M-Instruct` (Q4_K_M).
- **Pro High-Tier Option (8GB+ RAM devices):** `Llama-3.2-1B-Instruct` (Q4_K_M).

---

## 3. Token Streaming & Barge-In Cancellation

```mermaid
sequenceDiagram
    autonumber
    participant UI as Conversation UI
    participant Orch as AI Orchestrator
    participant Native as ModelBridgeJSI
    participant Engine as C++ Inference Thread

    Orch->>Native: generateStream(prompt, options)
    Native->>Engine: Spawn pthread with cancellation atomic flag
    loop Token Generation Loop
        Engine->>Engine: Sample next token
        Engine->>Native: onTokenCallback(token)
        Native->>Orch: onToken(token)
        Orch->>UI: Append token to Markdown bubble
        opt User Barge-In (Speaks during output)
            UI->>Orch: cancelGeneration()
            Orch->>Native: cancel()
            Native->>Engine: atomic_is_cancelled.store(true)
            Engine-->>Native: Thread cleanly terminated
            Native-->>Orch: Discard remaining tokens
        end
    end
```

---

## 4. Hardware Acceleration & Thread Topology
1. **Thread Count:** Clamped strictly to physical Big/Performance cores ($N_{\\text{threads}} = \\min(4, \\text{NumPerformanceCores})$) to prevent context-switching penalties.
2. **GPU Acceleration:** Optional OpenCL / Vulkan backend enabled when Mali-G68 / Adreno 642L or superior is detected, offloading matrix multiplications.
""")

# 3.2 Model Runtime Specification
write_doc("docs/03_ai_engine/02_model_runtime_specification.md", """# Model Runtime Specification

**Document ID:** DOC-AI-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Systems & Embedded Runtime Engineer  
**Classification:** Runtime Implementation Specification  
**Primary Engine:** llama.cpp NDK C++20 | OpenCL / Vulkan Backends  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Embedded Runtime Group | Detailed C++ runtime JNI wrapper, mmap configuration, quantization formats, and memory reclamation. |

---

## 1. Embedded C++ Engine Architecture

The runtime encapsulates `llama.cpp` compiled as an Android Shared Object (`libllama_engine.so`) using Android NDK r26b.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        libllama_engine.so                              │
├────────────────────────────────────────────────────────────────────────┤
│  ┌───────────────────────┐             ┌────────────────────────────┐  │
│  │ JNI Interface Bindings│             │ Model Context Holder       │  │
│  │ • nativeInitModel()   │             │ • llama_model*             │  │
│  │ • nativeGenerate()    │             │ • llama_context*           │  │
│  │ • nativeCancel()      │             │ • llama_batch              │  │
│  └───────────┬───────────┘             └─────────────▲──────────────┘  │
│              │                                       │                 │
│              ▼                                       │                 │
│  ┌───────────────────────────────────────────────────┴──────────────┐  │
│  │ Memory-Mapped Buffer Manager (mmap with MAP_SHARED)              │  │
│  │ • Fast Zero-Copy Weight Access                                   │  │
│  │ • Automatic OS Page Eviction under RAM Pressure                  │  │
│  └───────────────────────────────────▲──────────────────────────────┘  │
│                                      │                                 │
│  ┌───────────────────────────────────┴──────────────────────────────┐  │
│  │ Hardware Compute Backends                                        │  │
│  │ • ARM NEON SIMD Kernels (Default CPU)                            │  │
│  │ • OpenCL ggml-opencl.so (Adreno / Mali GPU)                      │  │
│  │ • Vulkan ggml-vulkan.so (Universal Android GPU)                  │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. JNI C++ Interface Contracts

```cpp
// llama_engine_jni.cpp
extern "C" {

JNIEXPORT jlong JNICALL
Java_com_localagent_core_ai_LlamaRuntime_nativeInitModel(
    JNIEnv* env, jobject thiz,
    jstring modelPath, jint nThreads, jint nCtx, jboolean useGpu) {
    
    const char* path = env->GetStringUTFChars(modelPath, nullptr);
    llama_model_params model_params = llama_model_default_params();
    model_params.use_mmap = true;
    model_params.use_mlock = false; // Never mlock on mobile to avoid LMK panic
    
    llama_model* model = llama_load_model_from_file(path, model_params);
    env->ReleaseStringUTFChars(modelPath, path);
    if (!model) return 0;

    llama_context_params ctx_params = llama_context_default_params();
    ctx_params.n_ctx = nCtx;
    ctx_params.n_threads = nThreads;
    ctx_params.n_threads_batch = nThreads;
    
    llama_context* ctx = llama_new_context_with_model(model, ctx_params);
    return reinterpret_cast<jlong>(new RuntimeHandle{model, ctx});
}

JNIEXPORT void JNICALL
Java_com_localagent_core_ai_LlamaRuntime_nativeGenerate(
    JNIEnv* env, jobject thiz, jlong handlePtr,
    jstring prompt, jobject callback) {
    // Token evaluation, sampling, and callback loop with atomic cancel check
}

JNIEXPORT void JNICALL
Java_com_localagent_core_ai_LlamaRuntime_nativeFree(
    JNIEnv* env, jobject thiz, jlong handlePtr) {
    auto* handle = reinterpret_cast<RuntimeHandle*>(handlePtr);
    if (handle) {
        llama_free(handle->ctx);
        llama_free_model(handle->model);
        delete handle;
    }
}

}
```

---

## 3. Quantization Specifications & Kernel Selection
1. **Q4_K_M (Medium k-quant):** Selected as optimal balance. Uses 4-bit quantization with 6-bit scales on half the attention matrices. Yields near FP16 perplexity ($+0.08\\text{ PPL}$) with a $65\\%$ RAM reduction.
2. **Q4_0 (Standard 4-bit):** Selected on legacy devices where NEON SIMD dot-product instructions (`dotprod`) are absent.
3. **KV-Cache Quantization:** In low-RAM mode, the KV-cache is quantized from `FP16` to `Q8_0`, cutting KV memory overhead by $50\\%$ without perceptible degradation in conversational cohesion.
""")

# 3.3 Model Manager Specification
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

Models are stored within internal, sandboxed app storage under `/data/user/0/com.localagent/files/models/`. No model weights are ever written to unencrypted public shared storage (SD card).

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

---

## 2. Model Catalog Metadata Schema

```typescript
export interface ModelMetadata {
  id: string;                     // e.g. "qwen2.5-0.5b-instruct-q4_k_m"
  displayName: string;            // "Qwen 2.5 0.5B Instruct"
  architecture: 'qwen2' | 'llama' | 'smollm';
  parameterCount: string;         // "490M"
  quantization: 'Q4_K_M' | 'Q4_0' | 'Q8_0';
  fileSizeFormatted: string;      // "392 MB"
  fileSizeBytes: number;          // 411041792
  sha256Checksum: string;
  minRamRequirementMb: number;    // 3500
  downloadUrl: string;            // Official HuggingFace / CDN HTTPS endpoint
  recommendedContextTokens: number;// 2048
  chatTemplate: 'chatml' | 'llama3' | 'zephyr';
  isBundledDefault: boolean;
}
```

---

## 3. Atomic Installation & Swap Protocol
1. **Resumable Download:** File chunks are downloaded to `.tmp.download` via Android `DownloadManager` or OkHttp chunked stream.
2. **Integrity Verification:** A background thread computes the SHA-256 hash. If it does not match `manifest.json`, the corrupted file is instantly deleted.
3. **Atomic Swap:** The active model runtime is paused; existing context is released; the `active_model.link` symlink is updated atomically; the new runtime initializes.
""")

# 3.4 Prompt & Context Management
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

Small language models (0.5B–1B) experience rapid attention degradation when their context window is saturated. The system enforces strict token partitioning:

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

---

## 2. ChatML System Prompt Template for Small Models

Distilled models require concise, highly structured prompts without conversational bloat:

```text
<|im_start|>system
You are a private offline Android AI assistant. Today is 2026-10-29.
Your responses must be direct, factual, and brief.
When the user asks you to perform an action, use the exact JSON format:
{"tool": "tool_name", "params": {"key": "value"}}
Never invent tool names. If no tool matches, answer with plain text.

Available tools:
- set_alarm(time: string [HH:MM], label: string)
- create_note(title: string, body: string)
- get_device_status()
- toggle_torch(state: boolean)

User memories:
{RETRIEVED_USER_MEMORIES}
<|im_end|>
{CONVERSATION_HISTORY}
<|im_start|>user
{CURRENT_USER_INPUT}<|im_end|>
<|im_start|>assistant
```

---

## 3. Dynamic Compaction & Rolling Eviction
- When the total prompt exceeds 1,550 tokens, the orchestrator triggers **Turn Compaction**.
- Oldest conversation turns are trimmed FIFO, preserving the initial user intent and the most recent 2 turns.
- If memory payloads exceed 350 tokens, memories are ranked by cosine similarity and only the top $K=3$ facts are retained.
""")

# 3.5 AI Orchestrator Specification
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

## 1. Orchestrator Responsibilities

The `AIOrchestrator` is the central TypeScript coordinator that governs conversation flow:
1. Ingests transcribed user text from the voice pipeline.
2. Queries the local memory store for relevant facts.
3. Constructs the token-budgeted prompt.
4. Executes the local LLM generation stream.
5. Detects whether the output represents a direct conversational response or a structured tool request.
6. Dispatches tool requests to the Native Tool Sandbox.
7. Feeds tool outputs back into the LLM context for final verbal response synthesis.

---

## 2. Intent Parsing & Routing Architecture

```mermaid
flowchart TD
    Input[Transcribed User Input] --> PreFilter{Fast Regex Rule Match?}
    PreFilter -- Yes (e.g. 'Stop', 'Flashlight on') --> DirectTool[Direct Native Execution]
    PreFilter -- No --> BuildPrompt[Assemble Context & Memory]
    BuildPrompt --> LLM[Local LLM Stream]
    LLM --> JSONCheck{Is JSON Tool Call?}
    JSONCheck -- Yes --> Validate[Validate Schema with Ajv]
    Validate -- Valid --> Sandbox[Execute Tool in Kotlin Sandbox]
    Validate -- Invalid --> Correction[Re-prompt with Error]
    Sandbox --> ToolResult[Obtain Execution Result]
    ToolResult --> FollowUpLLM[LLM Synthesizes Natural Voice Answer]
    JSONCheck -- No --> StreamTTS[Stream Markdown to UI & TTS]
```

---

## 3. ReAct Execution Bounds & Recursion Safety
- **Maximum Depth:** $N=3$ ReAct iterations. Small models can enter infinite loops if a tool fails.
- **Step Timeout:** Any single tool execution or generation step exceeding 6.0 seconds is immediately aborted.
- **Fallback Recovery:** If an invalid tool schema is emitted twice consecutively, the orchestrator halts tool calling and speaks: *"I understood your request but could not execute the device action safely."*
""")

# 3.6 Agent Architecture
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

On resource-constrained mobile hardware, complex multi-agent architectures (e.g., AutoGen, CrewAI) cannot run due to memory limits. Instead, the system uses a **Single-Agent Bounded ReAct Loop**:

```text
Thought: Evaluate user requirement and check available tools.
Action: Emit JSON tool payload.
Observation: Receive tool execution result from Android OS.
Thought: Synthesize user-facing response.
Final Answer: Speak and display natural language result.
```

---

## 2. Guardrails Against Runaway Execution
1. **No Autonomous State Drift:** The agent has zero persistent background autonomy unless explicitly invoked by voice or scheduled WorkManager task.
2. **Intermediate Checkpointing:** Every action and observation is committed to the local SQLite audit log before the next step commences.
3. **Emergency Brake:** Tapping anywhere on the screen or speaking "Cancel" / "Stop" instantly aborts the agent loop.
""")

# 3.7 Memory Architecture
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

## 1. Dual-Memory Topology

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        MEMORY DUAL TOPOLOGY                            │
├───────────────────────────────────┬────────────────────────────────────┤
│ SHORT-TERM EPISODIC MEMORY        │ LONG-TERM FACTUAL MEMORY           │
│ • Rolling active session turns    │ • Declarative user preferences     │
│ • Volatile RAM buffer             │ • Entity facts (names, codes, keys)│
│ • Cleared upon session timeout    │ • Persisted in SQLite with vectors │
└───────────────────────────────────┴────────────────────────────────────┘
```

---

## 2. Hybrid Retrieval Pipeline (BM25 + Cosine Vector Search)

$$\\\\text{Hybrid Score} = \\\\alpha \\\\times \\\\text{Score}_{\\\\text{BM25}} + (1 - \\\\alpha) \\\\times \\\\text{CosineSimilarity}(\\\\vec{q}, \\\\vec{d})$$
where $\\\\alpha = 0.40$.

```mermaid
flowchart TD
    UserQuery[User Query Text] --> Embed[ONNX Embedding Kernel: all-MiniLM-L6-v2]
    UserQuery --> FTS[SQLite FTS5 Full-Text Match]
    Embed --> VecSearch[Vector Cosine Search in SQLite]
    FTS --> Merge[Reciprocal Rank Fusion RRF]
    VecSearch --> Merge
    Merge --> Filter[Threshold Filter: Score > 0.68]
    Filter --> PromptInject[Inject Top 3 Facts into Context]
```

---

## 3. Memory Extraction & Privacy Controls
- Memories are extracted only from explicit statements (e.g., *"Remember that..."*, *"My car is..."*).
- Users can view, edit, or delete individual memories at any time in the Memory Explorer.
""")

# 3.8 Tool-Calling Architecture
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

Small language models frequently output malformed JSON (missing braces, trailing commas, invalid quotes). To guarantee $100\\%$ syntactically valid tool payloads, the C++ engine enforces a **GBNF (GGML BNF) Grammar**:

```bnf
root   ::= tool_call | conversational_text
tool_call ::= "{\\"tool\\": \\"" [a-z_]+ "\\", \\"params\\": " json_object "}"
json_object ::= "{" ( ws string ws ":" ws value ( ws "," ws string ws ":" ws value )* )? ws "}"
value  ::= string | number | "true" | "false" | "null"
string ::= "\\"" [^"\\\\]* "\\""
number ::= "-"? [0-9]+ ("." [0-9]+)?
ws     ::= [ \\t\\n]*
```

When grammar enforcement is active, the model's sampling logits are masked: **it is mathematically impossible for the LLM to emit a character that violates the JSON grammar.**

---

## 2. Tool Parameter Validation (Ajv / Zod)
Even valid JSON may have invalid types (e.g. an alarm time of `"99:99"`). Before reaching native Android APIs, all payloads pass through strict Zod validators:
```typescript
export const SetAlarmSchema = z.object({
  time: z.string().regex(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/, "Invalid HH:MM format"),
  label: z.string().max(50).default("AI Alarm"),
});
```
""")

print("Section 3 generated successfully.")
