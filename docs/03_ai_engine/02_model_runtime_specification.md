# Model Runtime Specification

**Document ID:** DOC-AI-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Native Systems & Embedded Runtime Engineer  
**Classification:** Runtime Implementation Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`) | `expo-local-ai` Expo Module  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Embedded Runtime Group | C++ runtime JNI wrapper in Expo Modules API, mmap configuration, quantization formats. |

---

## 1. Expo Module C++ Engine Architecture (`expo-local-ai`)

The runtime encapsulates `llama.cpp` compiled as an Android Shared Object inside the `modules/expo-local-ai/android/` CMake build tree.

```kotlin
// ExpoLocalAiModule.kt
package expo.modules.localai

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoLocalAiModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("ExpoLocalAi")

        AsyncFunction("loadModel") { modelPath: String, contextSize: Int, threads: Int ->
            LlamaNativeBridge.initModel(modelPath, threads, contextSize)
        }

        AsyncFunction("unloadModel") {
            LlamaNativeBridge.freeModel()
        }

        Function("cancelGeneration") {
            LlamaNativeBridge.requestCancel()
        }
    }
}
```
