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
# SECTION 9: APIS & INTERFACES
# ==============================================================================

# 9.1 Internal Service Contracts
write_doc("docs/09_apis_and_interfaces/01_internal_service_contracts.md", """# Internal Service Contracts & Event Bus Specification

**Document ID:** DOC-API-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Distributed Systems & API Architect  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Systems Architecture Group | Internal asynchronous message bus, topic taxonomy, and payload definitions. |

---

## 1. Internal Message Bus Architecture

```typescript
export interface AgentEventBus {
  publish<T extends AgentEventTopic>(topic: T, payload: EventPayloadMap[T]): void;
  subscribe<T extends AgentEventTopic>(topic: T, handler: (payload: EventPayloadMap[T]) => void): () => void;
}

export type AgentEventTopic =
  | 'voice:wake_word_detected'
  | 'voice:vad_speech_start'
  | 'voice:vad_speech_end'
  | 'voice:transcription_ready'
  | 'ai:token_stream_chunk'
  | 'ai:tool_call_requested'
  | 'tool:execution_started'
  | 'tool:execution_finished'
  | 'voice:tts_sentence_ready'
  | 'system:thermal_warning';
```
""")

# 9.2 Native Bridge Contracts
write_doc("docs/09_apis_and_interfaces/02_native_bridge_contracts.md", """# Native Bridge (TurboModule / JSI) Contracts

**Document ID:** DOC-API-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Bridge & JSI Systems Architect  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Native Bridge Group | Full TurboModule TypeScript specs for Voice, Inference, Tools, Storage, and Security. |

---

## 1. TurboModule Specifications

```typescript
import type { TurboModule } from 'react-native';

export interface NativeVoiceModule extends TurboModule {
  startWakeWordDetection(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  startVoiceCapture(): Promise<void>;
  stopVoiceCapture(): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  getAudioMetrics(): { rms: number; peak: number };
}

export interface NativeInferenceModule extends TurboModule {
  loadModel(modelPath: string, contextSize: number, threads: number): Promise<boolean>;
  unloadModel(): Promise<void>;
  generateStream(prompt: string, temperature: number, maxTokens: number): void;
  cancelGeneration(): Promise<void>;
  getModelStatus(): { isLoaded: boolean; modelId: string; memoryFootprintMb: number };
}

export interface NativeToolsModule extends TurboModule {
  executeTool(toolName: string, paramsJson: string): Promise<string>;
  getAvailableTools(): string; // JSON string of tools
  hasPermission(toolName: string): boolean;
  requestPermission(toolName: string): Promise<boolean>;
}
```
""")

# 9.3 AI Runtime Interface
write_doc("docs/09_apis_and_interfaces/03_ai_runtime_interface.md", """# AI Runtime Interface Specification

**Document ID:** DOC-API-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Systems Lead  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | AI Systems Group | Abstract C++ and Kotlin interfaces for swappable on-device LLM runtimes. |

---

## 1. Kotlin AI Runtime Abstract Contract

```kotlin
interface ILocalLLMRuntime {
    fun initialize(modelPath: String, config: RuntimeConfig): Result<Unit>
    fun generate(
        prompt: String,
        options: GenerationOptions,
        onToken: (token: String) -> Unit
    ): GenerationResult
    fun cancel()
    fun release()
    fun getMemoryFootprintBytes(): Long
}

data class GenerationOptions(
    val temperature: Float = 0.2f,
    val topP: Float = 0.95f,
    val maxTokens: Int = 512,
    val grammarBnf: String? = null,
    val stopTokens: List<String> = listOf("<|im_end|>", "<|endoftext|>")
)
```
""")

# 9.4 STT Interface
write_doc("docs/09_apis_and_interfaces/04_stt_interface.md", """# Speech-to-Text (STT) Interface Specification

**Document ID:** DOC-API-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Engineering Team  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Speech Group | Abstract STT interface, PCM chunking, and transcription response models. |

---

## 1. STT Engine Contract

```kotlin
interface ISTTEngine {
    fun initialize(modelFile: File): Boolean
    fun transcribe(audioPcm16: ShortArray, sampleRate: Int = 16000): STTResult
    fun transcribeStreaming(audioChunk: ShortArray, onPartialText: (String) -> Unit): STTResult
    fun release()
}

data class STTResult(
    val text: String,
    val confidence: Float,
    val latencyMs: Long,
    val languageDetected: String = "en"
)
```
""")

# 9.5 TTS Interface
write_doc("docs/09_apis_and_interfaces/05_tts_interface.md", """# Text-to-Speech (TTS) Interface Specification

**Document ID:** DOC-API-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Speech Synthesis Group  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Synthesis Team | TTS engine abstraction, queue management, and audio stream callbacks. |

---

## 1. TTS Engine Contract

```kotlin
interface ITTSEngine {
    fun initialize(context: Context, voiceConfig: VoiceConfig): Boolean
    fun speak(text: String, queueMode: QueueMode, onDone: () -> Unit)
    fun stop()
    fun setSpeechRate(rate: Float) // 0.5f to 2.0f
    fun release()
}

enum class QueueMode {
    FLUSH,  // Stops ongoing speech and speaks immediately (for barge-in)
    ADD     // Appends sentence to playback queue
}
```
""")

# 9.6 Tool Interface
write_doc("docs/09_apis_and_interfaces/06_tool_interface.md", """# Tool & Plugin Interface Specification

**Document ID:** DOC-API-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Tool Integration Architect  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Tool Systems Group | Unified tool plugin interface, parameter schemas, and security tier classifications. |

---

## 1. Tool Plugin Definition

```typescript
import { z } from 'zod';

export interface AgentTool<TParams = any, TResult = any> {
  name: string;
  description: string;
  securityTier: 1 | 2 | 3;
  schema: z.ZodSchema<TParams>;
  execute(params: TParams, context: ToolContext): Promise<TResult>;
}

export interface ToolContext {
  sessionId: string;
  timestamp: number;
  isConfirmedByUser: boolean;
}
```
""")

# 9.7 Memory Interface
write_doc("docs/09_apis_and_interfaces/07_memory_interface.md", """# Memory Subsystem Interface Specification

**Document ID:** DOC-API-007  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Data Retrieval Specialist  
**Classification:** Interface Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Memory Systems Group | Storage, querying, vector similarity, and eviction contracts. |

---

## 1. Memory Subsystem Contract

```typescript
export interface IMemoryStore {
  saveMemory(fact: string, category: string, confidence: number): Promise<string>;
  searchMemories(query: string, limit?: number, minConfidence?: number): Promise<MemorySearchResult[]>;
  updateMemory(id: string, newFact: string): Promise<void>;
  deleteMemory(id: string): Promise<void>;
  clearAllMemories(): Promise<void>;
}

export interface MemorySearchResult {
  id: string;
  factText: string;
  category: string;
  similarityScore: number; // 0.0 - 1.0
}
```
""")

# 9.8 Future FastAPI API Contracts
write_doc("docs/09_apis_and_interfaces/08_future_fastapi_api_contracts.md", """# Future FastAPI API Contracts (Hybrid Cloud / BYOK)

**Document ID:** DOC-API-008  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Backend Architecture Lead  
**Classification:** Optional Hybrid API Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Backend Architecture Group | OpenAPI 3.1 specification for optional zero-data-retention hybrid relays and self-hosted Ollama gateways. |

---

## 1. OpenAPI 3.1 Specification (Selected Endpoints)

```yaml
openapi: 3.1.0
info:
  title: Local Private AI Voice Agent - Zero-Retention Hybrid Relay
  version: 1.0.0
  description: Optional stateless ephemeral relay for heavy 70B+ model reasoning and encrypted web search.
paths:
  /v1/chat/completions:
    post:
      summary: Ephemeral OpenAI-compatible chat completion proxy
      description: Forwards request to user's configured BYOK provider. Strips IP, zero logging, zero disk caching.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                model:
                  type: string
                messages:
                  type: array
                stream:
                  type: boolean
      responses:
        '200':
          description: Streaming token chunks
```
""")

print("Section 9 generated successfully.")
