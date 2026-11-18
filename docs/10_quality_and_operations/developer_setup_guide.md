# Developer Onboarding & Native Toolchain Setup Guide

**Master Document ID:** DOC-OPS-013  
**Status:** Approved / Authoritative Runbook  
**Date:** 2026-11-18  
**Author:** DevOps & Systems Engineering Team  
**Subsystem:** Quality & Operations (`docs/10_quality_and_operations/`)  
**Standards Reference:** `.agents/skills/software-engineering-standards/references/09_android_and_native_engineering.md` & `11_git_and_documentation_standards.md`

---

## 1. Overview & System Requirements

This document provides a comprehensive, end-to-end setup guide for engineers building, testing, and contributing to the **Local-First Private AI Voice Assistant for Android**.

Because the application compiles native C++20 standard library templates and high-performance neural runtimes (`llama.rn`, `react-native-sherpa-onnx`), building requires specific toolchain versions.

### Required Software Prerequisites

| Tool                           | Required Version              | Verification Command             | Notes                                 |
| :----------------------------- | :---------------------------- | :------------------------------- | :------------------------------------ |
| **Node.js**                    | `>= 20.0.0` (LTS recommended) | `node -v`                        | Core JS/TS runtime                    |
| **npm**                        | `>= 10.0.0`                   | `npm -v`                         | Package manager                       |
| **Java Development Kit (JDK)** | **JDK 17** (Temurin / Zulu)   | `java -version`                  | Android Gradle Plugin 8.x requirement |
| **Android Studio**             | Ladybug (2024.2+) or Koala    | Android Studio > About           | IDE & SDK Manager                     |
| **Android SDK Platform**       | **API 35** (Android 15)       | `sdkmanager --list`              | Target SDK                            |
| **Android NDK**                | **r26b** (`26.1.10909125`)    | `sdkmanager "ndk;26.1.10909125"` | **Mandatory for C++20 `llama.rn`**    |
| **CMake**                      | **`3.22.1`**                  | `cmake --version`                | Native build generator                |
| **Git**                        | `>= 2.40.0`                   | `git --version`                  | Version control                       |

---

## 2. Environment Variables Configuration

Set the following environment variables in your system profile (`~/.bashrc`, `~/.zshrc`, or Windows Environment Variables):

### macOS / Linux:

```bash
export JAVA_HOME="/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_NDK_HOME="$ANDROID_HOME/ndk/26.1.10909125"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
```

### Windows (PowerShell):

```powershell
[System.Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Eclipse Adoptium\jdk-17.0.x-hotspot", "User")
[System.Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
[System.Environment]::SetEnvironmentVariable("ANDROID_NDK_HOME", "$env:LOCALAPPDATA\Android\Sdk\ndk\26.1.10909125", "User")
$env:Path += ";$env:ANDROID_HOME\platform-tools;$env:ANDROID_NDK_HOME"
```

---

## 3. Toolchain Installation via Android SDK Manager

Open a terminal and install the exact certified NDK and CMake versions via `sdkmanager`:

```bash
# Install Android Platform 35 and Build Tools
sdkmanager "platforms;android-35" "build-tools;35.0.0"

# Install Certified NDK r26b (26.1.10909125)
sdkmanager "ndk;26.1.10909125"

# Install CMake 3.22.1
sdkmanager "cmake;3.22.1"
```

> [!WARNING]
> **Do not use NDK r23, r25, or r27 preview builds.**  
> Older NDKs lack full C++20 `std::span` and `std::filesystem` support required by `llama.cpp`. Newer uncertified NDKs may introduce header incompatibilities with React Native's CMake toolchain.

---

## 4. Qualcomm Hexagon DSP / HTP Architecture

The repository supports experimental hardware offload to the Qualcomm Hexagon Tensor Processor (HTP) on compatible Snapdragon SoCs (e.g. Snapdragon 8 Gen 2 / 8 Gen 3):

1. **Prebuilt Binaries**: The app packages precompiled Hexagon HTP runtime libraries (`libggml-htp-*.so`) within the release native build pipeline.
2. **Runtime Offload Detection**: The app does not assume DSP availability based solely on chipset string matching. `HardwareCapabilityService` queries Android system properties and tests initial model-layer offload. If Hexagon runtime libraries cannot initialize or allocation fails, execution automatically falls back to CPU vector instructions (ARM NEON).
3. **Hexagon SDK Compilation**: To rebuild Hexagon HTP binaries from source, install Qualcomm Hexagon SDK 5.x and set `HEXAGON_SDK_ROOT`. Rebuild using the provided CMake flags in `android/app/CMakeLists.txt`. For standard application and UI development, recompiling Hexagon binaries is not required.

---

## 5. Local Debug Keystore Generation

Android development builds require a valid local debug keystore at `android/app/debug.keystore`. If this file is missing when cloning the repository, generate it using `keytool`:

```bash
cd android/app
keytool -genkey -v -keystore debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
cd ../..
```

---

## 6. Repository Setup & Dependency Installation

```bash
# 1. Clone repository
git clone https://github.com/example/local-private-ai-voice-agent.git
cd local-private-ai-voice-agent

# 2. Install Node dependencies hermetically
npm install

# 3. Verify TypeScript type safety
npm run typecheck

# 4. Verify ESLint compliance
npm run lint

# 5. Verify Prettier code formatting
npm run format:check
```

---

## 7. Offline Automated Testing Runbook

The repository includes a comprehensive, 100% offline test suite covering all Clean Architecture layers. Tests execute hermetically in Airplane Mode without external API calls or network egress:

```bash
# Run full unified Node.js test suite (491 tests across 36 test files)
npm test

# Run Vitest offline AI backend manager test suite (33 tests)
npm run test:backend

# Run comprehensive test pipeline (typecheck, lint, format:check, npm test, npm run test:backend)
npm run test:all
```

All 524 tests must pass with exit code 0 before submitting pull requests or making architectural changes.

---

## 8. Building and Running on Physical Device

Because the application uses custom native C++ modules (`llama.rn`, `expo-voice-service`, `expo-agent-tools`), **Expo Go is not supported**. Connect a physical Android device via USB with USB Debugging enabled:

```bash
# 1. Verify adb detects connected device
adb devices

# 2. Build and launch debug APK on connected device
npx expo run:android

# 3. Start local Metro bundler (if not automatically launched)
npx expo start --dev-client
```

### Build Troubleshooting:

- **`CMake Error: C++20 features not supported`**: Verify `ANDROID_NDK_HOME` points to `26.1.10909125`.
- **`Execution failed for task ':app:validateSigningDebug'`**: Ensure `android/app/debug.keystore` exists.
- **`Out of Memory during Gradle build`**: Ensure `gradle.properties` allocates `-Xmx4096m`.
