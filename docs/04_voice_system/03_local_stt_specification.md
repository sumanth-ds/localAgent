# Local Speech-to-Text (STT) Specification

**Document ID:** DOC-VOICE-003  
**Version:** 1.1.0  
**Status:** Approved / Engineering Baseline Reconciled  
**Date:** 2026-11-18  
**Author:** Speech Recognition Systems Lead  
**Classification:** STT Specification  
**Primary Engine:** Next-gen Kaldi Sherpa-ONNX (Streaming Zipformer2)  
**Secondary Fallback:** Android OS SpeechRecognizer  
**Reference ADR:** [ADR-001](../02_core_architecture/adrs/ADR-001_sherpa_onnx_stt_engine.md)

---

## Document Revision History

| Version | Date       | Author                  | Summary of Changes                                                                                                                                                                                 |
| :------ | :--------- | :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0.0   | 2026-10-29 | Speech Technology Group | Whisper.cpp integration, streaming audio decoding, and Word Error Rate (WER) targets.                                                                                                              |
| 1.1.0   | 2026-11-18 | Speech Systems Lead     | Updated production engine specification: Sherpa-ONNX streaming Zipformer is the primary production engine; Whisper.cpp is unbundled; documented Android SpeechRecognizer fallback (AUDIT-DOC-003). |

---

## 1. Production Engine Architecture (AUDIT-DOC-003 Reconciled)

The primary on-device Speech-to-Text engine is **Next-gen Kaldi Sherpa-ONNX** with streaming Zipformer models (`react-native-sherpa-onnx`):

- **Model Package**: `sherpa-onnx-streaming-zipformer-en-20M-2023-02-17` (INT8 quantized).
- **Sub-components**: `encoder.int8.onnx` (12 MB), `decoder.int8.onnx` (2 MB), `joiner.int8.onnx` (1 MB), `tokens.txt` (50 KB). Total package: ~15 MB.
- **Audio Stream**: Receives 16kHz, 16-bit Mono PCM chunks (1,280 samples / 80ms) from `VoiceForegroundService`.
- **Transducer Decoding**: Streaming Zipformer processes audio frames incrementally as audio arrives, emitting partial tokens with $\le 60\text{ ms}$ decode latency.

---

## 2. Engine Comparison & Deployment Strategy

| Engine Variant                   | Weight Size | RAM Footprint | RTF (Real-Time Factor)    | Clean WER | Background Noise WER | Deployment Status             |
| :------------------------------- | :---------- | :------------ | :------------------------ | :-------- | :------------------- | :---------------------------- |
| **Sherpa-ONNX Zipformer (INT8)** | **15 MB**   | **~120 MB**   | **0.12 (8.3x real-time)** | **~8.4%** | **~13.5%**           | **Active Production Default** |
| Android OS SpeechRecognizer      | 0 MB (OS)   | OS-managed    | Dynamic                   | Variable  | Variable             | Secondary Fallback            |
| Whisper-tiny.en (Q5_1)           | 42 MB       | ~110 MB       | 0.18 (5.5x real-time)     | ~9.2%     | ~14.8%               | Deprecated (Non-streaming)    |
| Whisper-base.en (Q5_1)           | 85 MB       | ~195 MB       | 0.38 (2.6x real-time)     | ~6.8%     | ~11.1%               | Deprecated (Exceeds budget)   |

---

## 3. Streaming Word Error Rate (WER) and Latency Targets

- **Target Audio Latency**: Sub-100ms algorithmic latency on 16kHz PCM streams.
- **Time-to-First-Transcript (TTFT-STT)**: Partial transcript generated within 120ms of user speech onset.
- **Endpoint Detection**: Silence threshold of 450ms triggers final transcript emission.
