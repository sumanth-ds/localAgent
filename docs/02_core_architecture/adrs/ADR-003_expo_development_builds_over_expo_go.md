# ADR-003: Expo Development Build (`expo-dev-client`) as Mandatory Target

**Master Document ID:** DOC-ADR-003  
**Status:** Accepted  
**Date:** 2026-11-16  
**Author:** Android & DevOps Systems Architect  
**Subsystem:** Native Platform & Build Pipeline (`android/`, `modules/`)

---

## 1. Context & Problem Statement

Early documentation stated support for "Expo Go Client (v58.0.5 - UI / Mock Simulation Mode)". In reality, attempting to run this application inside the standard pre-compiled Expo Go client causes immediate fatal runtime crashes.

The application relies on custom native modules and C++ standard library templates:

1. `llama.rn`: On-device LLM inference via `llama.cpp` compiled with Android NDK C++20 and CMake.
2. `modules/expo-voice-service`: Native Android Foreground Service (`VoiceForegroundService.kt`) with low-latency `AudioRecord` PCM capture and audio focus management.
3. `modules/expo-agent-tools`: Android OS automation, notification listeners, and system intent dispatchers.
4. `react-native-sherpa-onnx`: C++ JNI bindings to ONNX Runtime and Sherpa-ONNX streaming Zipformer engines.

Standard Expo Go does not contain these custom native C++ libraries or Android manifest service declarations.

---

## 2. Decision Drivers

1. **Native C++20 Execution**: High-performance local inference (`llama.cpp` and Sherpa-ONNX) requires native compilation for `arm64-v8a` ABI with NEON vector instructions.
2. **Persistent Foreground Service**: Voice assistant audio recording requires Android `FOREGROUND_SERVICE_MICROPHONE` permissions and native lifecycle management.
3. **Developer Clarity**: Eliminating wasted engineering hours attempting to launch native C++ code in Expo Go sandbox.

---

## 3. Considered Options

1. **Maintain Expo Go UI Simulation Mode with Extensive Mock Shims**:
   - _Pros_: Allows pure JavaScript UI rendering without building native APK.
   - _Cons_: Massive surface area of mock stubs that diverge from native reality; high risk of "works in mock, crashes on device"; high maintenance overhead.
2. **Mandate Expo Development Build (`expo-dev-client`) / Native Android Run**:
   - _Pros_: Executes 100% real native code paths, true NDK binaries, actual Android services, and real hardware acceleration; standard practice for production Expo New Architecture apps.
   - _Cons_: Developers must have Android SDK 35, NDK r26b, and CMake installed locally.

---

## 4. Decision Outcome

**Selected Option**: **Expo Development Build (`expo-dev-client`)** and direct Android execution (`npx expo run:android`) are established as the **sole authoritative development and production targets**.

### Actions:

- Clarified documentation in `docs/README.md` and root `README.md` that native development builds are strictly required.
- Deprecated misleading references to "Expo Go Simulation Mode" (AUDIT-DOC-005).
- Documented prerequisites (JDK 17, Android SDK 35, NDK `26.1.10909125`, CMake 3.22.1+) in `docs/10_quality_and_operations/developer_setup_guide.md`.

---

## 5. Consequences

### Positive:

- Total fidelity between development and production environments.
- Zero crashes caused by missing native bridges.
- Fast, predictable iteration using React Native New Architecture and Hermes engine.

### Negative:

- Onboarding requires configuring local Android development prerequisites.

### Neutral:

- Automated tests run hermetically in headless Node.js/Vitest test harness with isolated mocks in `tests/mocks/`.
