# Local-First AI Engineering Standards

## 1. Core Principle: Zero Involuntary Cloud Egress

**Rule of Default**: All intelligence tasks (speech recognition, intent understanding, tool calling, text generation, speech synthesis) must execute on physical device hardware by default. 
- Network access must never be initiated without explicit user consent.
- Zero bytes of audio, prompt text, model weights, or conversation context may leave the device unless the user explicitly configures a BYOK (Bring Your Own Key) cloud provider.
- Complete application functionality must be verified in Airplane Mode.

---

## 2. On-Device Model Architecture & Modalities

The system manages distinct on-device modalities. An acceleration capability in one modality does **not** imply acceleration in another:

```text
LocalAIRuntime
├── LLM Runtime:       llama.rn (llama.cpp GGUF) → CPU, Adreno GPU (OpenCL/Vulkan), Hexagon NPU
├── STT Speech:        react-native-sherpa-onnx (Whisper / Zipformer INT8 ONNX)
├── TTS Speech:        react-native-sherpa-onnx (VITS / Piper ONNX) / Android TTS Engine
├── KWS / Wake Word:   sherpa-onnx keyword spotter / Android VoiceInteractionService
└── OCR / Vision:      expo-pdf-text-extract / local OCR
```

### Modality Independence Rule:
Never assume that because the device supports GPU inference for LLM, that STT or TTS also uses GPU. Each engine must independently probe, report, and manage its hardware acceleration backend.

---

## 3. Model Integrity & Lifecycle Management

### A. Download & Storage Standards
1. **Never Bundle Models in APK/AAB**:
   - GGUF and ONNX model files must never be placed inside the `android/app/src/main/assets/` directory or checked into git.
   - Models must be downloaded on demand to sandboxed private application storage: `${FileSystem.documentDirectory}/models/`.
2. **Cryptographic Checksum Verification**:
   - Every downloadable model in `ModelCatalog.ts` must have a pinned SHA-256 hash and byte size.
   - Before model loading, `ModelIntegrityVerifier` must verify the file:
     1. Magic bytes validation (e.g., GGUF magic `0x46554747`).
     2. Exact file size matching.
     3. SHA-256 hash match against the pinned catalog value.
   - If validation fails, quarantine and delete the file immediately; never pass corrupt weights to C++ runtimes.

### B. Memory Lifecycle & Model Swapping
On mobile devices (Android), available RAM is severely constrained (typically 4GB–12GB total system RAM).
1. **Exclusive Modality Loading**:
   - Avoid keeping large LLM context memory allocated while performing heavy background audio processing if memory headroom is under 1.5GB.
2. **Explicit Unload Hooks**:
   - When switching models, navigating away from active sessions, or receiving `onTrimMemory(TRIM_MEMORY_RUNNING_CRITICAL)`, the runtime must explicitly invoke `release()` on `NativeLlamaRuntime` to deallocate the KV cache and native model weights.
3. **Nullify Native References**:
   - In JNI/C++ bindings, dangling native pointers cause immediate SIGSEGV crashes. Always nullify pointers after native `free()`.

---

## 4. Model Quantization & Format Standards

On mobile ARM64 hardware:
- **Format**: Strictly GGUF (v3) for LLM models; ONNX INT8/FP16 for speech and audio models.
- **Quantization Types**:
  - `Q4_K_M`: The production baseline for 1B–3B parameter models (e.g., Llama-3.2-1B, Qwen2.5-1.5B/3B, SmolLM2-1.7B). Offers the optimal balance between token perplexity, inference speed, and memory usage.
  - `IQ4_XS` / `Q3_K_M`: Permissible for low-RAM devices (<= 4GB physical RAM) to prevent Out-Of-Memory (OOM) kills.
  - `Q8_0` or `FP16`: **Prohibited for mobile on-device LLMs** due to excessive memory footprint and thermal throttling.

---

## 5. Token Generation & Streaming Inference

### Streaming Token-by-Token
- All LLM inference must be streamed asynchronously via callbacks or async iterables (`yield token`).
- UI state and speech synthesis must begin on the earliest meaningful tokens rather than waiting for the complete generation.

### Reasoning Artifact Filtering
- Models with internal reasoning (e.g., DeepSeek-R1-Distill, Qwen-2.5-Thinking) emit `<think>...</think>` tags.
- Runtimes must sanitize streaming outputs to strip thought tokens and control sequences before feeding tokens into:
  1. The TTS speech synthesis queue.
  2. The chat message UI renderer.
  3. The persistent conversation history store.

---

## 6. Context Window & KV Cache Budgeting

Mobile context windows must be tightly managed:

```text
┌──────────────────────────────────────────────────────────┐
│ Total Context Window (e.g., 2048 / 4096 tokens)          │
├─────────────────┬───────────────────┬────────────────────┤
│ System Prompt   │ Conversation      │ Tool Schema &      │
│ & Instructions  │ History (Sliding) │ Generation Output  │
│ (250 tokens)    │ (1200 tokens)     │ (598 tokens)       │
└─────────────────┴───────────────────┴────────────────────┘
```

1. **Context Window Cap**: Default to `n_ctx = 2048` on devices with <= 6GB RAM; max `n_ctx = 4096` on devices with >= 8GB RAM.
2. **Sliding Window History**: When conversation turns exceed the token budget, evict the oldest non-essential turns while pinning the system instruction and active tool results.
3. **KV Cache Offload**: Configure `n_threads` to match physical performance cores (typically 4 threads on big.LITTLE architectures). Do not set thread count to exceed physical core counts to prevent CPU scheduler thrashing.

---

## 7. Hardware Capability Detection & Thermal Policy

Hardware detection must determine runtime capabilities safely:

1. **Backend Verification**:
   - Never assume an Adreno or Mali GPU is available for inference just because the phone spec sheet lists one.
   - Adreno 600 series (e.g., Adreno 660 on Snapdragon 888) is below `llama.rn`'s verified GPU range; it must default to CPU unless a build confirms stable OpenCL offload.
   - Probe the native backend during initialization. Record the backend as CPU until the native engine affirmatively reports layer offload.
2. **Thermal & Battery Adaptation**:
   - `DeviceTelemetry` monitors thermal status:
     - `THERMAL_STATUS_NONE` / `LIGHT`: Full performance (4 threads, standard context).
     - `THERMAL_STATUS_MODERATE`: Reduce inference threads (e.g., 2 threads), truncate max generation tokens.
     - `THERMAL_STATUS_SEVERE` / `CRITICAL`: Halt generation, emit friendly error message, prevent device overheating.
   - When Battery Saver is active or battery < 15%, restrict background benchmark runs and model pre-loading.

---

## 8. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Why it is Forbidden | Proper Implementation |
| :--- | :--- | :--- |
| **Bundling 2GB GGUF in APK** | Fails Google Play 150MB AAB limit, wastes download bandwidth. | Download models via `ModelDownloader` with SHA-256 checks. |
| **Silent Cloud Fallback** | Violates privacy guarantees and user trust. | If local model is unavailable, inform the user; never send prompts to cloud without permission. |
| **Unbounded Context History** | Leads to native memory allocation crash (OOM SIGKILL). | Enforce strict sliding window token truncation before prompting. |
| **Hardcoding GPU Acceleration** | Crashes on devices without compatible OpenCL/Vulkan drivers. | Detect via `HardwareAccelerationDetector` and fall back gracefully to CPU. |
| **Unsanitized Thought Tokens** | Reads `<think>` verbatim through TTS voice engine. | Filter `<think>` blocks using streaming regular expression / state parser. |

---

## 9. Verification & Compliance Checklist

- [ ] Does the application function with 100% features enabled while in Airplane Mode?
- [ ] Are all downloaded model files verified against SHA-256 checksums before loading?
- [ ] Are native model contexts released when the session ends or on system memory warnings?
- [ ] Does streaming inference strip `<think>` tokens from TTS and UI outputs?
- [ ] Does hardware capability detection safely fall back to CPU when GPU offload is unsupported?
