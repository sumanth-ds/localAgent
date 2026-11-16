# Latency and Performance Engineering Standards

## 1. End-to-End Voice Pipeline & Latency Budgets

For a voice assistant to feel natural and conversational, the total turnaround time between user speech offset and agent speech onset must be minimal. The end-to-end voice pipeline consists of the following discrete stages:

```text
[Audio Capture]
       │
       ▼
[Voice Activity Detection (VAD)]  ── < 150ms speech endpoint detection
       │
       ▼
[Speech-to-Text (STT)]            ── < 300ms for final audio chunk
       │
       ▼
[Intent Routing & Fast-Path]     ── < 50ms regex / router check
       │
       ▼
[Context Construction]           ── < 30ms sliding window + memory retrieval
       │
       ▼
[LLM Inference (TTFT)]           ── < 800ms Time-To-First-Token
       │
       ▼
[Sentence Chunker & TTS]         ── < 250ms Time-To-First-Audio (TTFA)
       │
       ▼
[Audio Playback Stream]          ── Concurrent with remaining token generation
```

### Measured Performance Budgets (Production Targets)

| Pipeline Metric | Budget (Target) | Degraded (Warning) | Unacceptable (Blocker) |
| :--- | :--- | :--- | :--- |
| **VAD Speech End Detection** | <= 200 ms | 200 – 400 ms | > 500 ms |
| **STT Chunk Transcription** | <= 300 ms | 300 – 600 ms | > 1000 ms |
| **Intent Fast-Path Routing** | <= 50 ms | 50 – 100 ms | > 150 ms |
| **Time-To-First-Token (TTFT)**| <= 800 ms | 800 – 1500 ms | > 2000 ms |
| **LLM Token Speed (ARM64)** | >= 12 tokens/sec | 7 – 11 tokens/sec | < 6 tokens/sec |
| **Time-To-First-Audio (TTFA)**| <= 1200 ms | 1200 – 2000 ms| > 2500 ms |
| **Local Tool Execution** | <= 100 ms | 100 – 300 ms | > 500 ms |
| **Cold App Startup** | <= 1200 ms | 1200 – 2000 ms| > 3000 ms |
| **Warm App Startup** | <= 400 ms | 400 – 700 ms | > 1000 ms |

---

## 2. Sentence Chunking & Pipelined TTS Streaming

### The Pipelined Synthesis Pattern
Never wait for the LLM to complete its entire response (which could take 3–10 seconds) before sending text to Text-To-Speech (TTS).
- Use `SentenceChunker` to stream tokens into clause/sentence buffers.
- As soon as a complete sentence or clause boundary is reached (marked by `.`, `!`, `?`, `;`, or `,` after at least 6 words), immediately dispatch the chunk to the TTS synthesis queue.
- While the user listens to Sentence 1, the LLM generates Sentence 2 and TTS synthesizes Sentence 2 concurrently in the background.

```typescript
// Pipelined Streaming Pattern
async function streamAndSynthesize(tokenStream: AsyncIterable<string>) {
  const chunker = new SentenceChunker();
  for await (const token of tokenStream) {
    const completeSentence = chunker.pushToken(token);
    if (completeSentence) {
      await ttsEngine.enqueueSpeech(completeSentence);
    }
  }
  const remaining = chunker.flush();
  if (remaining) {
    await ttsEngine.enqueueSpeech(remaining);
  }
}
```

---

## 3. Thread Management & Non-Blocking Architecture

### Main Thread Protection
The React Native JavaScript thread and Android Main UI Thread must **never** be blocked:
1. **Never perform synchronous file IO or crypto operations** on the JS thread. Always use asynchronous APIs (`expo-file-system`, `expo-crypto`, `fs/promises`).
2. **C++ Inference Offload**:
   - `llama.rn` and `sherpa-onnx` run on native background POSIX threads managed by C++.
   - Communication between C++ native threads and JS must use asynchronous bridge events or JSI callbacks with minimal payload size.
3. **Audio Capture Buffer Transfer**:
   - Audio ring buffers must be populated in native C++ (`AudioRecord` thread) without round-tripping through JavaScript for basic VAD processing.

---

## 4. Memory Profiling & RAM Budgets

On mobile devices, Out-Of-Memory (OOM) killer will terminate applications exceeding per-process memory limits.

### Application Memory Budget
- **Base React Native Application**: <= 150 MB RAM
- **Speech Engine (STT + TTS Models)**: <= 200 MB RAM
- **Local LLM Model Context (Q4_K_M 1B–3B)**: <= 1.2 GB RAM
- **Total Process Memory Ceiling**: <= 1.6 GB RAM

### Prevention of Memory Leaks
1. **Model Context Release**: Explicitly call `free()` when switching LLM models.
2. **Audio Buffer Deallocation**: Clean up byte buffers and unregister audio recording listeners when sessions pause or end.
3. **Image / Document Extraction**: Large PDF or image text extraction buffers must be garbage-collected immediately following extraction.

---

## 5. Battery & Thermal Optimization

On-device AI workloads place heavy demands on mobile SoCs:
1. **Thread Throttling**:
   - big.LITTLE architectures: Pin inference threads to performance cores (typically 4 threads). Do not spin up threads on efficiency cores (adds heat without increasing token speed).
2. **Thermal State Listener**:
   - Integrate with Android's `PowerManager.OnThermalStatusChangedListener`.
   - When thermal status transitions to `SEVERE` or `CRITICAL`, immediately reduce inference workload or halt non-critical tasks.
3. **Background Download Efficiency**:
   - Model downloads must use Android `WorkManager` with `NetworkType.UNMETERED` (Wi-Fi) and `RequiresCharging` constraints when possible.

---

## 6. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Performance Consequence | Required Practice |
| :--- | :--- | :--- |
| **Waiting for full LLM output before TTS** | TTFA spikes from 1.2s to 6.0s (horrible UX). | Use `SentenceChunker` for immediate streaming synthesis. |
| **Allocating threads > physical CPU cores** | OS thread scheduler contention; inference slows down by 30%. | Clamp `n_threads = min(4, physicalCores)`. |
| **Sync JSON parse on large transcripts** | Drops frames on UI thread (jank). | Chunk transcript operations or use background worker. |
| **Unbounded Audio Buffers** | Progressive memory leak leading to OOM crash. | Use a fixed-size ring buffer for audio capture. |
| **Polling loops for model readiness** | Drains battery and keeps CPU awake. | Use reactive Promises and event listeners (`EventEmitter`). |

---

## 7. Verification & Benchmarking Checklist

- [ ] Is Time-To-First-Token (TTFT) <= 800ms on benchmark target device?
- [ ] Is Time-To-First-Audio (TTFA) <= 1200ms using streaming sentence chunking?
- [ ] Is total resident memory (RSS) kept under 1.6 GB during active generation?
- [ ] Are UI frame rates maintained at 60fps during background speech synthesis?
- [ ] Are benchmarks measured using real device timers (`performance.now()`) rather than simulated estimates?
