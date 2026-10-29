# Speech-to-Text (STT) Interface Specification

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
```
