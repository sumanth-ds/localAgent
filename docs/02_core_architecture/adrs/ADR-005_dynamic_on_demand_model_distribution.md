# ADR-005: On-Demand Model Weight Downloads with Sandboxed SHA-256 Verification

**Master Document ID:** DOC-ADR-005  
**Status:** Accepted  
**Date:** 2026-11-16  
**Author:** AI Systems Lead & Mobile Release Engineer  
**Subsystem:** AI Runtime & Model Distribution (`src/engine/ai/`, `src/speech/models/`)

---

## 1. Context & Problem Statement

On-device AI applications require significant model weight storage:

- Small Language Model GGUF weights (e.g. Qwen2.5-0.5B to 1.5B Q4_K_M): 350 MB – 1.1 GB.
- Sherpa-ONNX streaming Zipformer STT weights: ~15 MB.
- TTS Piper / VITS voice models: ~30 MB – 60 MB.

Packaging these weights directly inside the Android Application Bundle (AAB) or APK would cause the install artifact size to exceed Google Play Store limits (200 MB for base APKs), impose excessive initial download times, and prevent hardware-specific model selection (e.g., INT8 vs FP16 variants).

Conversely, downloading model weights at runtime presents critical security and data integrity risks:

1. Malicious or corrupted model files could exploit vulnerabilities in C++ GGUF or ONNX parsers.
2. Incomplete downloads on unstable mobile networks could cause persistent app crashes on launch.
3. Empty placeholder URLs in catalog manifests would break model installation entirely (AUDIT-DOC-007).

---

## 2. Decision Drivers

1. **Lightweight Install Footprint**: Base APK size must remain compact (<50 MB) containing only application code, assets, and native runtimes.
2. **Cryptographic Integrity & Tamper Proofing**: All downloaded model weights must be cryptographically verified against pinned SHA-256 digests before execution.
3. **Resilient Chunked Downloads**: Resumable, background download support with progress tracking and automatic corrupted file cleanup.
4. **Hardware-Specific Optimization**: Enable users to select appropriate models matching their device RAM tier (2 GB, 4 GB, 8 GB+).

---

## 3. Considered Options

1. **Bundle Default GGUF & ONNX Weights in APK Assets**:
   - _Pros_: App is functional immediately after installation without secondary downloads.
   - _Cons_: Enormous APK size (>600 MB); breaks Google Play store limits; forces a single sub-optimal model variant on all devices.
2. **Dynamic On-Demand Model Download with Manifest Pinned SHA-256 Verification**:
   - _Pros_: Compact APK (<50 MB); users download only models suited to their RAM and language needs; downloads are verified via SHA-256; atomic file swap into private sandboxed app storage.
   - _Cons_: Requires an initial one-time model setup step after installation.

---

## 4. Decision Outcome

**Selected Option**: **Dynamic On-Demand Model Download with Manifest Pinned SHA-256 Verification**:

- Implemented in `src/speech/models/SpeechModelCatalog.ts` and `src/engine/ai/BackendDownloadManager.ts`.
- Pinned official release URLs and SHA-256 checksums in catalog manifests (resolving AUDIT-DOC-007).
- Models downloaded directly into sandboxed private application storage (`context.filesDir`).
- Atomic verification: downloaded files are checked for minimum file size and SHA-256 hash match before registration; corrupted or mismatched files are immediately purged.

---

## 5. Consequences

### Positive:

- Base application package remains slim and installs quickly.
- Pinned SHA-256 validation prevents arbitrary model substitution and corrupted weights execution.
- Verified in automated test suites (`tests/model-file-validator.test.ts`, `tests/audit-reliability-matrix.test.ts`).

### Negative:

- The device requires network connectivity for the initial model weight download before operating in 100% offline Airplane Mode.

### Neutral:

- Download progress is surfaced through reactive Zustand stores with clear percentage and byte telemetry.
