# AI & LLM Engine Architecture Specification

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
