# Technology Stack, Dependency Lifecycle & Platform Compatibility Audit

**Document ID**: AUDIT-TECH-001  
**Target Repository**: `e:\Freelancer\personalAssistance`  
**Application**: `local-private-ai-voice-agent` v1.0.0  
**Auditor Role**: Principal Software Architect & Senior Android Systems Engineer  
**Date**: 2026-11-16  
**Status**: Completed & Verified  

---

## 1. Executive Summary

This technology stack audit provides an exhaustive evaluation of all 24 runtime dependencies, 15 development dependencies, native libraries, SDK versions, compiler targets, and platform compatibility constraints.

The project demonstrates a high level of technical ambition by integrating cutting-edge mobile AI libraries, specifically `llama.rn` (Release Candidate) for on-device GGUF LLM execution and `react-native-sherpa-onnx` for next-generation streaming speech recognition. The app runs on React Native 0.88.1 with the New Architecture (Bridgeless mode, ReactHost) and Expo SDK 58.

However, several critical dependency vulnerabilities, maintenance risks, and platform limitations were identified:
1. **Redundant & Dead Dependencies**: `@dr.pogodin/react-native-fs` has zero imports across the entire repository. `patch-package` is configured as a postinstall script without a `patches/` directory.
2. **Sub-optimal Cryptography**: `crypto-js` is used to compute SHA-256 digests over base64 chunks for multi-hundred megabyte GGUF model files in JavaScript (`ModelFileValidator.ts`), creating severe main-thread stalls, while native `expo-crypto` is already present.
3. **High-Risk Single-Maintainer Packages**: `@paul_sizon/expo-pdf-text-extract` (v1.0.1) has minimal community adoption and no maintenance SLA.
4. **Google Play Services Coupling**: `com.google.mlkit:text-recognition:16.0.1` in `modules/expo-agent-tools` dynamically downloads OCR models via Google Play Services, causing OCR features to fail on de-Googled AOSP devices.
5. **Pre-release Volatility**: Both `llama.rn` (`^0.13.0-rc.8`) and `typescript` (`~6.0.3`) use pre-release versions that require special deprecation flags (`"ignoreDeprecations": "6.0"`).

---

## 2. Complete Runtime Dependencies Audit

The repository declares 24 production dependencies in `package.json`:

| Package Name | Declared Version | Resolved / Status | License | Repository Vitality & Maintenance Assessment | Production Suitability |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `react` | `19.3.0` | Exact | MIT | Core library. Official Expo SDK 58 React version. | **Production Ready** |
| `react-native` | `0.88.1` | Exact | MIT | Core framework. New Architecture enabled (`newArchEnabled: true`). Uses ReactHost and Bridgeless mode. | **Production Ready** |
| `expo` | `~58.0.25` | SemVer Minor | MIT | Active enterprise backing by Expo team. | **Production Ready** |
| `llama.rn` | `^0.13.0-rc.8` | Pre-release RC | MIT | llama.cpp React Native bindings. Actively maintained by mybigday/llama.rn. High performance NDK C++20 integration, OpenCL & Hexagon NPU offloading. | **High Risk (RC)** |
| `react-native-sherpa-onnx` | `^0.4.4` | Specialized | Apache 2.0 | Next-gen Kaldi on-device streaming ASR/TTS. Forces Gradle configuration cache disabled (`org.gradle.configuration-cache=false`). | **Conditionally Suitable** |
| `@dr.pogodin/react-native-fs` | `^2.41.0` | **REDUNDANT** | MIT | **Dead dependency**. 0 imports across `src/`, `modules/`, and `tests/`. Adds unneeded native bridging overhead. | **Remove Immediately** |
| `@paul_sizon/expo-pdf-text-extract` | `^1.0.1` | High Risk | MIT | Maintained by single author. Used in `DocumentTextExtractor.ts`. Lacks unit tests and long-term maintenance assurance. | **High Risk** |
| `crypto-js` | `^4.2.0` | Sub-optimal | MIT | Pure JS crypto library. Used in `ModelFileValidator.ts` and `MemoryVaultCipher.ts`. Causes JS thread blocking during large file hashing. | **Replace with Native** |
| `fflate` | `^0.8.3` | Stable | MIT | Ultra-fast, zero-dependency pure TypeScript compression library. Used for DOCX/PPTX text extraction. | **Production Ready** |
| `lucide-react-native` | `^0.395.0` | Stable | ISC | Standard vector icon library. | **Production Ready** |
| `react-native-safe-area-context`| `~5.11.1` | Expo Managed | MIT | Official Expo SDK 58 package for Android 15 edge-to-edge window insets. | **Production Ready** |
| `react-native-screens` | `~4.30.0` | Expo Managed | MIT | Native fragment navigation primitives. | **Production Ready** |
| `react-native-svg` | `15.16.0` | Exact | MIT | SVG rendering for voice orb and visualizers. | **Production Ready** |
| `zod` | `^3.23.8` | Stable | MIT | Schema validation and tool payload validation. | **Production Ready** |
| `zustand` | `^4.5.2` | Stable v4 | MIT | Lightweight reactive state management (18 stores). | **Production Ready** |
| `expo-constants` | `~58.0.10` | Expo Managed | MIT | System device properties and build manifest metadata. | **Production Ready** |
| `expo-crypto` | `~58.0.8` | Expo Managed | MIT | Hardware-accelerated cryptographic primitives. | **Production Ready** |
| `expo-dev-client` | `~58.0.20` | Expo Managed | MIT | Custom development build launcher. | **Production Ready** |
| `expo-document-picker` | `~58.0.5` | Expo Managed | MIT | System file picker for document summarization. | **Production Ready** |
| `expo-file-system` | `~58.0.13` | Legacy API used| MIT | Imports from `expo-file-system/legacy`. Modern Next-Gen FileSystem API should be targeted. | **Needs Migration** |
| `expo-haptics` | `~58.0.8` | Expo Managed | MIT | Tactile feedback for voice state transitions. | **Production Ready** |
| `expo-notifications` | `~58.1.9` | Expo Managed | MIT | Background download and timer notification dispatching. | **Production Ready** |
| `expo-secure-store` | `~58.0.3` | Expo Managed | MIT | Hardware-backed Android Keystore encrypted key/value storage. | **Production Ready** |
| `expo-status-bar` | `~58.0.5` | Expo Managed | MIT | Edge-to-edge status bar styling. | **Production Ready** |

---

## 3. Development Dependencies & Tooling Audit

| Package Name | Declared Version | Purpose & Findings |
| :--- | :--- | :--- |
| `@babel/core` | `^7.20.0` | Transpilation engine. Required by React Native Metro bundler. |
| `@expo/config-plugins` | `~58.0.6` | Custom Expo prebuild plugin API. |
| `@types/crypto-js` | `^4.2.2` | Type declarations for `crypto-js`. |
| `@types/react` | `~19.3.0` | React 19 type definitions. |
| `babel-preset-expo` | `~58.0.10` | Expo Babel preset. |
| `eslint` | `^10.14.0` | Static code analysis engine. |
| `expo-modules-core` | `~58.1.0` | Core native bridging layer for Expo modules under `modules/`. |
| `patch-package` | `^8.0.1` | **Redundant**. Hooked in `postinstall`, but no `patches/` folder exists. |
| `prettier` | `^3.9.10` | Code formatter. |
| `react-refresh` | `^0.19.0` | Fast refresh engine. |
| `tsx` | `^4.23.15` | Fast TypeScript execution runner for Node test runner. |
| `typescript` | `~6.0.3` | **Pre-release compiler**. Configured with `"ignoreDeprecations": "6.0"`. May exhibit non-standard type evaluation compared to TypeScript 5.8 LTS. |
| `typescript-eslint` | `^8.72.1` | ESLint TypeScript plugin. |
| `vite` | `^8.3.5` | Bundler engine for Vitest. |
| `vitest` | `^5.1.0` | Unit test framework used for `BackendDownloadManager.test.ts`. |

---

## 4. Deep-Dive on Problematic Dependencies

### 4.1 `@dr.pogodin/react-native-fs` (Redundant Dead Dependency)
- **Declared in `package.json`**: `"@dr.pogodin/react-native-fs": "^2.41.0"`
- **Codebase Search**: Complete grep across `src/`, `modules/`, and `tests/` yields **0 imports**.
- **Impact**: It links an unnecessary native Android library (`react-native-fs`) into the Gradle build graph, increasing build times and APK size without delivering any functionality.
- **Remediation**: Run `npm uninstall @dr.pogodin/react-native-fs`.

### 4.2 `crypto-js` (JavaScript Thread Blocking & Performance Hazard)
- **Declared in `package.json`**: `"crypto-js": "^4.2.0"`
- **Active Usages**:
  - `src/engine/ai/ModelFileValidator.ts`: lines 1, 8, 15, 21. Uses `CryptoJS.algo.SHA256` to compute checksums over base64 chunks of GGUF model files.
  - `src/engine/memory/MemoryVaultCipher.ts`: lines 1, 15, 19, 26, 28. Implements AES-256-CBC and HMAC-SHA256 in JavaScript.
  - `tests/model-file-validator.test.ts`: line 3.
- **Performance Hazard**: Computing SHA-256 over a 500 MB – 1.5 GB GGUF model file using pure JavaScript `CryptoJS` on mobile hardware can take over 60 seconds and completely freezes the JavaScript event loop, dropping UI frames and causing Application Not Responding (ANR) warnings.
- **Remediation**:
  1. In `ModelFileValidator.ts`, migrate hashing to `expo-crypto` (`Crypto.digestStringAsync` or native file hashing in `expo-agent-tools`).
  2. In `MemoryVaultCipher.ts`, migrate encryption to native Android Keystore via `expo-secure-store` or WebCrypto (`globalThis.crypto.subtle`).
  3. Remove `crypto-js` and `@types/crypto-js` from `package.json`.

### 4.3 `com.google.mlkit:text-recognition:16.0.1` (Google Play Services Lock-in)
- **Location**: `modules/expo-agent-tools/android/build.gradle`: line 27.
- **Problem**: `text-recognition:16.0.1` is the thin client variant of Google ML Kit. It does not bundle OCR model weights; instead, it relies on Google Play Services to download and execute the OCR engine dynamically.
- **Impact on Local-First Privacy**:
  1. On de-Googled devices (GrapheneOS, CalyxOS, AOSP emulators without Google Play Store), the OCR tool throws an initialization exception or hangs indefinitely.
  2. If the user is offline in Airplane Mode before Google Play Services downloads the OCR model, screen text extraction fails.
- **Remediation**: Replace with either the fully bundled offline variant (`com.google.mlkit:text-recognition-bundled:16.0.0`) which embeds the OCR model directly in the app, or an embedded ONNX OCR engine.

### 4.4 `llama.rn` (`^0.13.0-rc.8`) (Release Candidate Volatility)
- **Status**: Release Candidate (`0.13.0-rc.8`).
- **Technical Context**: `llama.rn` provides the native C++20 bindings to `llama.cpp`. It is crucial for offline GGUF inference, context window memory mapping (`useMmap: true`), GPU acceleration (`libOpenCL.so`), and Hexagon DSP acceleration (`libggml-htp-*.so`).
- **Risks**:
  1. Upstream breaking changes across release candidate increments (e.g. changes in `initLlama` parameters or token callback signatures).
  2. Gradle caching instability: `rnllamaVariants` requires precise ABI filtering to prevent 150+ MB APK bloat.
- **Remediation**: Lock the version to an exact release commit or stable tag, avoiding loose caret (`^`) SemVer resolution in `package.json`.

---

## 5. Android Architecture & Hardware Compatibility

### 5.1 ABI Filtering (`arm64-v8a`)
The project strictly enforces 64-bit ARM architecture:
- `android/app/build.gradle`: line 112: `abiFilters "arm64-v8a"`
- `android/gradle.properties`: line 45: `reactNativeArchitectures=arm64-v8a`
- `plugins/withLlamaCpp.js`: line 11: `abiFilters "arm64-v8a"`

**Compatibility Evaluation**:
- **arm64-v8a**: 100% of modern Android devices released since 2018 run 64-bit ARM.
- **armeabi-v7a (32-bit ARM)**: Excluded. LLM inference on 32-bit ARM is impractical due to the 4 GB virtual address space limit (mmap for 1.5 GB GGUF fails). Excluding 32-bit ARM is an optimal engineering decision.
- **x86 / x86_64 (Emulators)**: Excluded from APK builds. Running on standard Android Studio x86_64 emulators requires an ARM translation layer (such as Android 11+ ARM translation on x86_64 system images) or building an x86_64 variant of `llama.rn` and `sherpa-onnx`.

### 5.2 Qualcomm Hexagon DSP / HTP Acceleration
- Application bundles 5 Hexagon Tensor Processor `.so` libraries in `android/app/src/main/assets/ggml-hexagon/`:
  - `libggml-htp-v73.so` (Snapdragon 8 Gen 1)
  - `libggml-htp-v75.so` (Snapdragon 8 Gen 2)
  - `libggml-htp-v79.so` (Snapdragon 8 Gen 3)
  - `libggml-htp-v81.so`
  - `libggml-htp-v85.so` (Snapdragon 8 Gen 4 / Snapdragon X Elite)
- **Finding**: Qualcomm Hexagon acceleration is functional only on supported Snapdragon SoCs with Qualcomm FastRPC drivers (`libcdsprpc.so`). On MediaTek, Google Tensor, or Samsung Exynos devices, the runtime must gracefully fall back to CPU vector instructions (ARM Neon / dotprod / i8mm).

### 5.3 OpenCL GPU Driver Crash Hazard on Older Adreno GPUs
- In `src/engine/ai/HardwareAccelerationDetector.ts`: lines 147–162, GPU priority is set with `nGpuLayers: 99` whenever a physical GPU is detected.
- **Vulnerability**: Qualcomm Adreno 600 series GPUs (e.g. Adreno 660 in Snapdragon 888) have known buggy OpenCL driver implementations that crash native worker threads during llama.cpp matrix multiplication. The detection algorithm lacks a safety blocklist for Adreno 600 series GPUs.

---

## 6. Technology Replacement & Refactoring Roadmap

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   DEPENDENCY REFACTORING STRATEGY                      │
├──────────────────────────┬──────────────────────┬──────────────────────┤
│ Current Dependency       │ Recommended Action   │ Technical Benefit    │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ @dr.pogodin/react-native-fs│ Prune / Remove     │ Eliminates dead      │
│                          │                      │ native bridging.     │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ crypto-js                │ Replace with native  │ Eliminates 60s+ JS   │
│                          │ expo-crypto & Keystore│ main-thread freezes. │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ text-recognition:16.0.1  │ Replace with bundled │ 100% offline OCR     │
│ (Google Play Services)   │ ML Kit or ONNX OCR   │ on de-Googled AOSP.  │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ @paul_sizon/expo-pdf-... │ Encapsulate behind   │ Shields app from     │
│                          │ adapter contract     │ unmaintained library │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ typescript: ~6.0.3       │ Pin to stable 5.8+   │ Eliminates compiler  │
│                          │                      │ deprecation warnings.│
└──────────────────────────┴──────────────────────┴──────────────────────┘
```
