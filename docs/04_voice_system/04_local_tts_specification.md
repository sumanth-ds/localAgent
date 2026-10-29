# Local Text-to-Speech (TTS) Specification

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

$$\text{Perceived Audio Latency} \le \text{Time-To-First-Sentence} + \text{TTS Chunk Synthesis Time} \approx 450\text{ ms} + 180\text{ ms} = 630\text{ ms}$$
