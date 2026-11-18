# ADR-001: Next-gen Kaldi Sherpa-ONNX Streaming Zipformer over Whisper.cpp

**Master Document ID:** DOC-ADR-001  
**Status:** Accepted  
**Date:** 2026-11-16  
**Author:** Speech Technology Lead & Systems Architect  
**Subsystem:** Voice & Speech Recognition (`src/engine/voice/`)

---

## 1. Context & Problem Statement

A sub-second voice turnaround is essential for natural mobile dialogue. The engineering standard specifies a Time-to-First-Audio (TTFA) $\le 1200\text{ ms}$ and speech recognition latency $\le 300\text{ ms}$.

Initially, early product specifications proposed Whisper.cpp (`whisper-tiny.en` / `whisper-base.en`). However, Whisper models are inherently encoder-decoder sequence-to-sequence architectures that operate on 30-second chunk spectrograms. While quantized Whisper.cpp can achieve fast batch processing on modern mobile CPUs, streaming incremental audio chunks causes high compute repetition, high thermal dissipation, and non-negligible tail latency (300–600ms on mobile devices).

The team required a streaming-native, low-memory speech recognition engine compatible with Android NDK and React Native that can process incoming 16kHz PCM audio buffers in real time.

---

## 2. Decision Drivers

1. **Streaming Latency**: Processing incoming PCM audio chunks (80ms–160ms) with sub-100ms algorithmic latency.
2. **Memory Footprint**: Total STT runtime RSS must not exceed 150 MB RAM to preserve the 1.6 GB device ceiling.
3. **Hardware Acceleration**: Support for ONNX Runtime with CPU Vector (NEON) and NNAPI/GPU acceleration.
4. **Offline Zero-Egress**: 100% on-device execution in Airplane Mode without external cloud endpoints.
5. **Acoustic Robustness**: High recognition accuracy on multi-accent English (`en-US`, `en-IN`, `en-GB`).

---

## 3. Considered Options

1. **Whisper.cpp (`whisper-tiny.en`)**:
   - _Pros_: Widely adopted, high baseline accuracy in quiet environments.
   - _Cons_: Non-streaming architecture requires repeated re-encoding of chunk buffers; higher memory overhead (~180–220 MB); latency spikes on Android thermal throttling.
2. **Google On-Device SpeechRecognizer (Android OS)**:
   - _Pros_: Built into Android OS, zero app bundle footprint.
   - _Cons_: Highly inconsistent across OEM distributions; requires Google Play Services; potential data egress risks on non-AOSP devices; cannot be guaranteed in pure Airplane Mode across all OEMs.
3. **Next-gen Kaldi Sherpa-ONNX (Streaming Zipformer2)**:
   - _Pros_: True streaming transducer (RNN-T / Emformer / Zipformer) processing audio frames incrementally; lightweight INT8 quantized weights (~15 MB encoder/decoder/joiner); minimal RAM footprint (<140 MB); Real-Time Factor (RTF) $\le 0.12$ (8.3x faster than real-time); full ONNX runtime portability with Android NDK bindings via `react-native-sherpa-onnx`.
   - _Cons_: Requires separate token table and multi-part ONNX model distribution (encoder, decoder, joiner, tokens).

---

## 4. Decision Outcome

**Selected Option**: Next-gen Kaldi **Sherpa-ONNX** with streaming Zipformer (`react-native-sherpa-onnx`) as the primary production STT engine, with Android OS `SpeechRecognizer` retained strictly as a secondary fallback if models are not yet downloaded.

### Implementation Details:

- Integrated in `src/engine/voice/SherpaSpeechEngine.ts`.
- Pre-configured catalog manifest in `src/speech/models/SpeechModelCatalog.ts` (`sherpa-onnx-streaming-zipformer-en-20M-2023-02-17`) with INT8 quantized models.
- Audio input fed from `expo-voice-service` at 16kHz 16-bit mono PCM.

---

## 5. Consequences

### Positive:

- Drastic reduction in Speech-to-Text latency: partial transcripts stream in real-time as the user speaks, allowing immediate intent parsing upon silence endpoint detection.
- Memory consumption dropped by ~40% compared to Whisper.cpp baselines.
- Zero external network dependencies, ensuring 100% compliance with zero-egress standards.

### Negative:

- Initial architectural documentation in `docs/` drifted by continuing to reference Whisper.cpp until reconciled by AUDIT-DOC-003.

### Neutral:

- Users download the Zipformer model package (~15 MB) on initial setup via `SpeechModelCatalog`.
