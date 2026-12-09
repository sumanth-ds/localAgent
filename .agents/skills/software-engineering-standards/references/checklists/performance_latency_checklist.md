# Performance and Latency Review Checklist

Use this checklist during **Phase 4 (Implement)** and **Phase 5 (Validate)** to verify latency and resource consumption:

## 1. Latency Budgets Verification
- [ ] **Time-To-First-Token (TTFT)**: Verified <= 800ms on reference target device?
- [ ] **Time-To-First-Audio (TTFA)**: Verified <= 1200ms using streaming sentence chunking?
- [ ] **Speech-to-Text (STT)**: Chunk processing latency <= 300ms?
- [ ] **Text-to-Speech (TTS)**: First chunk audio generation <= 250ms?
- [ ] **Fast-Path Intent Routing**: Deterministic matching <= 50ms?
- [ ] **Local Tool Execution**: Execution time <= 100ms?

## 2. Threading & Concurrency Protection
- [ ] **Main Thread Unblocked**: Are heavy I/O, crypto, model verification, and inference operations off the main JS/UI thread?
- [ ] **Hardware Thread Clamping**: Are native inference threads clamped to physical performance cores (e.g., max 4 threads)?
- [ ] **Sentence Chunking Active**: Does TTS synthesis start on the first complete sentence rather than waiting for full generation?
- [ ] **Immediate Interruption (Barge-In)**: Does user speech immediately abort token generation and silence audio in < 50ms?

## 3. Memory & Resource Footprint
- [ ] **RAM Ceiling**: Is total app resident memory (RSS) kept under 1.6 GB during peak generation?
- [ ] **Deterministic Native Cleanup**: Are native LLM contexts explicitly freed upon session completion?
- [ ] **Audio Ring Buffers**: Are audio capture buffers bounded and freed after speech turns?
- [ ] **Memory Trim Handling**: Does the app respond correctly to Android `onTrimMemory` events?

## 4. Battery & Thermal Impact
- [ ] **Thermal Throttling Guard**: Does inference thread count throttle down during `SEVERE` or `CRITICAL` thermal states?
- [ ] **No Busy-Wait Polling**: Are asynchronous events, Promises, or EventEmitters used instead of `setInterval` polling loops?
- [ ] **Background Model Downloads**: Are large downloads gated by Wi-Fi and charging constraints via Android WorkManager?

---

**Performance Review Sign-Off**:
- **Reviewer**: AI Coding Agent / Performance Engineer
- **Status**: [ ] Approved  [ ] Changes Required
- **Measured Latency Benchmarks**:
