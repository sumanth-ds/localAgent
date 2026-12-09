# Android Release Build, App Size, and GPU Acceleration Plan

**Status:** Proposal. Two build-blocking fixes were applied to in-flight edits so the release build can be measured: AGP 9's ProGuard file default and disabling the incompatible configuration cache. No product/feature code has been changed.
**Date:** 2026-11-12
**Scope:** Android release pipeline (`:app:assembleRelease` / `:app:bundleRelease`), APK/AAB and installed size, and OpenCL GPU acceleration for local llama.cpp inference.

---

## 0. Executive summary

Three separate problems are mixed together. Fixing one does not fix the others.

| Problem | Measured cause | Realistic outcome |
|---|---|---|
| Release build takes ~10 minutes | llama.cpp is compiled from source on every build, sherpa-onnx compiles 4 ABIs, and Windows copies prefab `.so` files across drives | **≤30 s** for no-change builds, **90–150 s** for JS-only changes, **2–3 min** for native changes, **4–6 min** clean. A 30-second *JS or clean* build is not physically possible on this 4-core laptop. |
| APK is 56.6 MB / installed ~170 MB | ~14.4 MB of dead wake-word + Hexagon assets, an uncompressed JS bundle, bundled MLKit OCR, bundled FFmpeg, and duplicated compressed + extracted native libraries | **~32–33 MB** full APK with all features. **~19–21 MB** only for a "lite" APK that drops the local sherpa speech stack. Installed size cannot go below ~20 MB while a local LLM model is stored in app data. |
| GPU cannot be selected | The shipped APK contains **only the generic CPU llama library**. No OpenCL-enabled `.so` is built, packaged, or loaded. Detection therefore correctly reports "no GPU device". | Ship the OpenCL variant, relax the loader gate, and wire real device status into the UI. Works on Adreno (Snapdragon). Mali needs a separate decision because llama.cpp's Android OpenCL kernels are Adreno-optimised. |

### The three hard truths

1. **A 30-second clean release build is not achievable on this machine.** The measured warm build is **10 min 14 s** with 546 tasks already up-to-date and only 40 tasks executed. The 30-second target must be defined as *incremental inner-loop build*, and delivered through a separate `releaseLocal` lane plus native prebuilts. The store build belongs in CI.
2. **A <20 MB APK cannot contain both the local LLM and the local speech stack.** The llama + OpenCL + sherpa + ONNX Runtime + shared C++ runtime payload alone is larger than 20 MB compressed. The only honest paths to <20 MB are a lite flavour or dynamic delivery (Section 4.6).
3. **The ~170 MB figure is not the APK.** It is approximately `APK (56.6 MB) + extracted native libs (77.3 MB) + downloaded GGUF model(s) and app data`. Reducing the APK to 33 MB will not make the Settings screen show 20 MB while a 400 MB model is stored in app-private storage.

---

## 1. Measured baseline

### 1.1 Build

Command:

```powershell
cd android
.\gradlew.bat :app:assembleRelease --offline --console=plain
```

Result from `scratch/build-baseline.log`:

```
BUILD SUCCESSFUL in 10m 14s
586 actionable tasks: 40 executed, 546 up-to-date
ELAPSED_SECONDS=615.6
```

Notable log lines:

- `Building rnllama variants: rnllama`
- `:llama.rn:configureCMakeRelWithDebInfo[arm64-v8a]`
- `:llama.rn:buildCMakeRelWithDebInfo[arm64-v8a]`
- `:react-native-sherpa-onnx:configureCMakeRelWithDebInfo[armeabi-v7a|x86|x86_64]`
- `:react-native-sherpa-onnx:buildCMakeRelWithDebInfo[armeabi-v7a|x86|x86_64]`
- `Hard link ... failed. Doing a slower copy instead.` for several prefab libraries.
- `:app:createBundleReleaseJsAndAssets UP-TO-DATE` (JS bundling was not the bottleneck in this run).

The build spends almost all of its time in native compilation, not in Gradle configuration or R8.

### 1.2 APK composition (release, arm64 only)

Audited from `android/app/build/outputs/apk/release/app-release.apk`:

| Item | Compressed MB | Uncompressed MB | Notes |
|---|---:|---:|---|
| **Total** | **56.59** | **118.52** | 1,161 entries |
| `assets/sherpa-kws-mobile/*.onnx` | 12.06 | 13.48 | Wake word is permanently disabled |
| `lib/arm64-v8a/libonnxruntime.so` | 7.22 | 20.52 | Includes QNN execution provider |
| `lib/arm64-v8a/librnllama.so` | 4.52 | 10.77 | Generic CPU build only |
| `lib/arm64-v8a/libmlkit_google_ocr_pipeline.so` | 4.20 | 10.55 | Bundled MLKit OCR |
| `assets/index.android.bundle` | 4.10 | 4.10 | Stored uncompressed |
| `classes.dex` + `classes2.dex` | 4.44 | 11.08 | |
| `lib/arm64-v8a/libreactnative.so` | 2.25 | 6.72 | |
| `assets/ggml-hexagon/*.so` | 2.36 | 4.01 | Only useful for Hexagon NPU |
| `lib/arm64-v8a/libsherpa-onnx-jni.so` | 1.99 | 5.11 | |
| `lib/arm64-v8a/libsherpa-onnx-c-api.so` | 1.92 | 4.85 | |
| `assets/com/tom_roush/**` | 1.54 | 4.42 | PDFBox/fontbox resources |
| `lib/arm64-v8a/libhermesvm.so` | 1.09 | 2.58 | |
| `resources.arsc` | 0.98 | 0.98 | |
| `assets/mlkit-google-ocr-models/**` | 1.21 | 1.42 | |
| FFmpeg family (`avcodec`, `avformat`, `avutil`, `avfilter`, `swresample`, `shine`) | ~1.30 | ~3.10 | |
| `lib/arm64-v8a/libarchive.so` | 0.35 | 0.76 | |
| `lib/arm64-v8a/librnllama_jni.so` | 0.28 | 0.81 | |
| Everything else | ~3.5 | ~8.0 | `libc++_shared`, screens codegen, expo modules, etc. |

### 1.3 AAB and installed size

- Release AAB: ~102.7 MB (it contains additional/unstripped artifacts).
- Delivery APK from bundletool: ~71.6 MB (different packaging than the direct APK).
- Installed footprint approximately equals:

```
APK file (56.6 MB)
+ extracted native libraries (77.3 MB, because useLegacyPackaging = true)
+ downloaded GGUF model(s) (hundreds of MB)
```

`android/app/build.gradle` originally hardcoded `jniLibs.useLegacyPackaging true` even though `android/gradle.properties` sets `expo.useLegacyPackaging=false`. One of the two is wrong; the hardcoded value wins.

### 1.4 In-flight working-tree changes (read before starting)

While this plan was being written, `android/gradle.properties` and `android/app/build.gradle` were modified in the working tree (not committed). Treat these as an in-progress attempt at Phase A/C and reconcile them before starting:

| Change already present | Assessment |
|---|---|
| `org.gradle.configuration-cache=true` + `problems=warn` | **Reverted to `false`** after a measured failure in `react-native-sherpa-onnx`. See A3 for the exact error and the required patch. |
| `android.enablePngCrunchInReleaseBuilds=false` | Matches A5. Safe. |
| `android.enableDexingArtifactTransform=true`, `kotlin.incremental=true`, `kapt.incremental.apt=true` | Harmless; measure. |
| `rnllamaVariants=rnllama,rnllama_v8_2_dotprod_i8mm_hexagon_opencl` | Matches C2. The OpenCL prebuilt **is present** in `jniLibs` and exports `ggml_backend_opencl_reg`, so this builds the JNI wrapper and packages the GPU library. GPU still will not load until C3 relaxes the loader gate. |
| OpenCL packaging excludes removed | Correct for C2, but only meaningful after the prebuilt exists. |
| `useLegacyPackaging` switched from `true` to `expo.useLegacyPackaging` (`false`) | **Contradicts the size goal.** Native libraries will be stored uncompressed in the APK, increasing the direct-APK download by tens of MB. Revert to `true` for the direct APK, or make this a deliberate Play-only choice. Also note AGP 9 rejects the Groovy method-call form; use an explicit assignment. |
| `proguard-android.txt` selected unless `android.enableR8Optimize=true` | **Currently breaks the build on AGP 9** (see below). |

**Immediate blocker:** the working tree initially failed to configure with

```
Build file 'android/app/build.gradle' line: 153
`getDefaultProguardFile('proguard-android.txt')` is no longer supported since it includes `-dontoptimize`
```

AGP 9 requires `proguard-android-optimize.txt`. This has been corrected in the working tree by defaulting `android.enableR8Optimize` to `true`. Keep the flag if a non-optimized build is ever needed, but the default must be the optimized file. No other combination of the in-flight edits should be merged before the build is green; the build cannot be measured otherwise.

---

## 2. Target definitions

The requirements need to be stated in measurable terms before work starts.

| Term | Definition used in this plan | Target |
|---|---|---|
| Build time | Wall clock for `:app:assembleRelease --offline` on the current laptop (i5-1135G7, 4C/8T, 20 GB RAM) | No-change: ≤30 s. JS-only: ≤90 s. Native change: ≤3 min. Clean: ≤6 min. |
| APK size | `app-release.apk` bytes / 1,048,576 | Full: ≤33 MB. Lite: ≤20 MB. |
| Download size | Play delivery size reported by Play Console | Full: ≤30 MB. Lite: ≤18 MB. |
| Installed size | APK + `/data/app/.../lib` + app data | Full without models: ≤100 MB. With models: report separately. |
| GPU | User can select GPU on an Adreno device and inference reports non-zero offloaded layers | Verified on at least one Snapdragon device |

If the business truly requires **installed size <20 MB**, the only way is to remove local models from app storage and use a remote model. That is a product decision, not a build optimisation.

---

## 3. Workstream A — Build time

### A0. Add a measurement harness first

Create `scripts/build-release.ps1` that:

1. Runs `:app:assembleRelease` with `--offline --console=plain`.
2. Records wall time and task counts.
3. Optionally runs `--profile` and copies the HTML profile to `scratch/profile/`.
4. Prints APK size and SHA-256.

Use a fixed measurement protocol:

```powershell
# no code changes
.\scripts\build-release.ps1

# JS-only change
Add-Content src/App.tsx "// build-timing probe"
.\scripts\build-release.ps1

# native change
(Get-Item android/app/src/main/AndroidManifest.xml).LastWriteTime = Get-Date
.\scripts\build-release.ps1
```

Do not delete `android/build`, `android/app/build`, or `node_modules/*/android/build` between measurements unless testing a cold build.

---

### A1. Stop compiling llama.cpp on every build (biggest win)

**Evidence**

- `node_modules/llama.rn/android/gradle.properties` sets `rnllamaBuildFromSource=true`.
- `android/gradle.properties` sets `rnllamaBuildFromSource=false`, but the subproject's own `gradle.properties` wins.
- The baseline log confirms `Building rnllama variants: rnllama` and a CMake build of the full llama.cpp source.
- `node_modules/llama.rn/android/src/main/jniLibs/arm64-v8a/librnllama.so` (prebuilt, 12.67 MB) has SHA-256 `88587881…`, while the two source-built outputs are `E6AF085F…` and `7D17621A…`. **The npm prebuilt is not the same binary as the current source build.** The module comment says it forces a source build because of custom "Barbet arch + completion-loop" changes.

**Decision:** do not blindly switch to the npm prebuilt. Vendor *our current source build* instead.

**Steps**

1. Build the variant once with the current source:

   ```powershell
   cd node_modules/llama.rn/android
   # temporarily edit ../gradle.properties:
   # rnllamaBuildFromSource=true
   # rnllamaVariants=rnllama
   .\gradlew.bat :llama.rn:assembleRelease --offline --console=plain
   ```

2. Copy the produced libraries into a repository-owned prebuilt folder:

   ```
   android/prebuilt/llama/arm64-v8a/librnllama.so
   android/prebuilt/llama/arm64-v8a/librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so   # see Phase C
   ```

3. Add `scripts/prepare-llama-prebuilt.mjs` (run from `postinstall`) that copies these files into `node_modules/llama.rn/android/src/main/jniLibs/arm64-v8a/`, verifies SHA-256, and fails loudly on mismatch.

4. Patch `node_modules/llama.rn/android/gradle.properties` via `patch-package` so it no longer forces `rnllamaBuildFromSource=true`. Keep the root property as the single switch:

   ```properties
   # android/gradle.properties
   rnllamaBuildFromSource=false
   rnllamaVariants=rnllama
   ```

5. Keep a documented escape hatch:

   ```powershell
   .\gradlew.bat :app:assembleRelease -PrnllamaBuildFromSource=true
   ```

   This is needed whenever llama.cpp sources, the JNI wrapper, or the Barbet patch changes.

**Expected saving:** 3–5 minutes per build, and 8–12 minutes on a clean build.
**Risk:** the vendored binary can drift from the RN/llama.cpp source. Mitigation: CI job `llama-prebuilt` rebuilds it when `node_modules/llama.rn` version or `patches/llama.rn+*.patch` changes, and compares hashes.

**Alternative if vendoring is rejected:** keep `rnllamaBuildFromSource=true` but add an NDK `ccache` and GitHub Actions cache for `node_modules/llama.rn/android/.cxx` and `build/intermediates/cxx`. This is less effective locally because `./gradlew clean` still wipes `.cxx`.

---

### A2. Compile sherpa-onnx for arm64 only

**Evidence**

`node_modules/react-native-sherpa-onnx/android/build.gradle` hardcodes:

```groovy
ndk {
  abiFilters "arm64-v8a", "armeabi-v7a", "x86", "x86_64"
}
```

The app only ships `arm64-v8a` (`android/app/build.gradle` `abiFilters "arm64-v8a"`), but library modules do not inherit the app's filters. The baseline log configures and builds CMake for all four ABIs.

**Fix**

Patch the library with `patch-package` (or upstream a property):

```groovy
def sherpaAbis = (project.findProperty("sherpaOnnxAbis") ?: "arm64-v8a")
    .toString().split(",").collect { it.trim() }
ndk {
  abiFilters(*sherpaAbis)
}
```

Set in `android/gradle.properties`:

```properties
sherpaOnnxAbis=arm64-v8a
```

**Expected saving:** 2–3 minutes. Also removes 3 unnecessary JNI wrapper compilations.

**Risk:** debug builds on an x86_64 emulator will no longer work. Mitigation: keep `sherpaOnnxAbis=arm64-v8a,armeabi-v7a,x86,x86_64` in a `debug`-specific property or a Gradle flavour; only release is trimmed.

---

### A3. Enable Gradle configuration cache — **blocked by sherpa-onnx**

Add to `android/gradle.properties`:

```properties
org.gradle.configuration-cache=true
org.gradle.configuration-cache.problems=warn
org.gradle.parallel=true
org.gradle.caching=true
org.gradle.workers.max=4
org.gradle.daemon=true
org.gradle.vfs.watch=true
```

Notes:

- `workers.max=4` matches the 4 physical cores; 8 workers on this CPU causes context-switch thrash.
- Gradle 9.4.1 supports the configuration cache, but React Native/Expo plugins may still emit warnings. `problems=warn` lets the build succeed while collecting a list of incompatible tasks.
- **Measured blocker:** with the cache enabled, `:react-native-sherpa-onnx:downloadNativeLibsIfNeeded` fails with:

  ```
  Invocation of 'file' references a Gradle script object from a Groovy closure
  at execution time, which is unsupported with the configuration cache.
  ```

  The `react { }` block also starts `node` processes at configuration time (5 problems reported). The cache therefore cannot be used as-is.

**Decision:** keep `org.gradle.configuration-cache=false` until one of these is done:

1. Patch `node_modules/react-native-sherpa-onnx/android/prebuilt-download.gradle` to capture `project.file(...)` values into local variables at configuration time (no `file()` inside `doLast`/task actions). This is a contained patch and is the preferred fix.
2. Disable only the sherpa prebuilt task and point `jniLibs` at a committed prebuilt folder (same pattern as the llama prebuilt).
3. Leave the cache off and rely on A1, A2, and A4 for the speedup.

Do not merge a configuration-cache change that leaves the build failing. Measure with `--configuration-cache` only after the sherpa patch.

**Expected saving:** 20–40 s per build after the first run.

---

### A4. Fix the Windows cross-volume hard-link failure

**Evidence**

The baseline log repeats:

```
Hard link from 'C:\Users\Acer\.gradle\caches\9.4.1\transforms\...\libreactnative.so'
to 'E:\Freelancer\personalAssistance\...\libreactnative.so' failed.
Doing a slower copy instead.
```

Gradle's cache is on `C:` while the project is on `E:`. Every prefab native library is copied instead of hard-linked, for every module, on every build.

**Fix (choose one)**

1. Move the Gradle user home to the same volume and preserve the original path with a junction:

   ```powershell
   # Close all Gradle/Kotlin daemons first.
   cd android
   .\gradlew.bat --stop
   Remove-Item -Recurse -Force C:\GradleHomeBackup -ErrorAction SilentlyContinue
   Move-Item C:\Users\Acer\.gradle E:\gradle-home
   cmd /c mklink /J C:\Users\Acer\.gradle E:\gradle-home
   ```

   Then verify a build log no longer contains "Hard link ... failed".

2. Or set `GRADLE_USER_HOME=E:\gradle-home` permanently and accept a one-time dependency re-download.

**Expected saving:** 20–60 s per build. Also reduces SSD write amplification.

**Risk:** machine-level change; do it only with user confirmation and after stopping daemons.

---

### A5. Reduce packaging and R8 work

- `android/app/build.gradle` enables `crunchPngs` in release. The app has few PNGs; measure with it off:

  ```properties
  android.enablePngCrunchInReleaseBuilds=false
  ```

- Keep `minifyEnabled` and `shrinkResources` enabled for the store lane. They are not the main cost.
- `expo-dev-client` is a production dependency and its launcher/menu modules are compiled and packaged into release. It is a development tool:
  - Move it to `devDependencies`, or gate it behind a `debug`/`development` build type.
  - Expected saving: 30–60 s of Kotlin compilation and ~1–2 MB of dex/resources.
  - Verify deep links, dev menu, and `expo-dev-launcher` behaviour are not expected in production builds.

---

### A6. Introduce a fast local release lane

The store release build must run R8 + resource shrinking + Hermes. The inner loop does not need all of that.

Add a `releaseLocal` build type (or product flavour) in `android/app/build.gradle`:

```groovy
releaseLocal {
    initWith release
    signingConfig signingConfigs.debug
    minifyEnabled false
    shrinkResources false
    crunchPngs false
    matchingFallbacks = ['release']
    // keep Hermes, keep bundle compression off, keep the same native libraries
}
```

Add npm scripts:

```json
"android:apk:local": "cd android && gradlew.bat :app:assembleReleaseLocal --offline --console=plain",
"android:apk:release": "cd android && gradlew.bat :app:assembleRelease --offline --console=plain"
```

**Expected:** 60–90 s for a JS-only change, and under 15 s when nothing changed. The Metro/Hermes export is the floor here; it cannot fit in 30 s for a 4 MB bundle on this CPU.

This is the only defensible way to satisfy a "30 seconds" requirement without shipping unminified code to users. If 30 s for a JS-only change is a hard SLA, the only alternative is a development build served by a persistent Metro server, which is not a release APK.

---

### A7. CI alignment

Current CI is slower than necessary:

- `.github/workflows/android-size.yml` uses `--no-daemon --max-workers=2`.
- `.github/workflows/android-apk.yml` builds on `ubuntu-latest` with a 60-minute timeout.

Changes:

1. Use `--max-workers=4` and the Gradle daemon (CI runners are ephemeral, but the daemon still helps within a single job).
2. Cache `~/.gradle/caches`, `~/.gradle/wrapper`, `node_modules/.cache`, and `android/prebuilt`.
3. Add a `llama-prebuilt` job that rebuilds the vendored `.so` only when the llama.rn version or patches change.
4. Run the store build once (`bundleRelease`), derive the APK with `bundletool`, and audit both artifacts. Do not build APK and AAB separately.
5. Keep lint/typecheck/tests in the APK workflow; do not run them twice in the size workflow.

---

### A8. Expected build-time progression

| State | No change | JS-only change | Native/Kotlin change | Clean build |
|---|---:|---:|---:|---:|
| Baseline (measured) | 10m 14s | ~10m 30s | ~10m 30s | >15 min (estimated) |
| After A1 (prebuilt llama) | ~5m | ~5m | ~5m | ~8m |
| After A1 + A2 (single-ABI sherpa) | ~2m 30s | ~3m | ~3m | ~5m |
| After A1 + A2 + A4 | ~20–40 s | ~90–150 s | ~2–3 min | ~4–6 min |
| Plus A6 `releaseLocal` lane | ~10–15 s | ~60–90 s | ~60–120 s | ~3m |

These are estimates; each phase must be measured with the A0 harness before moving on.

---

## 4. Workstream B — App size

### B0. Decide what "size" means

Before deleting anything, record three numbers for the same build:

```powershell
# APK download size
(Get-Item android/app/build/outputs/apk/release/app-release.apk).Length / 1MB

# Installed size on device (replace with the real package path)
adb shell pm path com.localagent
adb shell du -sh /data/app/~~*/com.localagent-*
adb shell du -sh /data/data/com.localagent
adb shell du -sh /data/data/com.localagent/files/models
```

The last command is usually the largest. `ModelDownloader` keeps up to `MODEL_STORAGE_LIMIT = 2` models and writes them to `documentDirectory/models/`. A single Qwen2.5-0.5B Q4_K_M file is several hundred MB. This alone can explain most of a 170 MB reading.

**Action:** add a "Storage" section to settings that shows APK size, native lib size, and model size separately, with a "Remove old model" action. This prevents future size complaints that are actually model accumulation.

---

### B1. Remove dead assets and dead native paths

#### B1a. Wake-word assets — 12.06 MB compressed

**Evidence**

- `assets/sherpa-kws-mobile/{encoder,decoder,joiner}-*.onnx` are committed to git and packaged.
- `ExpoVoiceServiceModule.startWakeWordDetection()` returns `false` with the comment `// Wake word detection permanently disabled`.
- `AlwaysOnVoiceEngine` is never instantiated; only self-references exist.
- No JS/TS/Kotlin call site references `sherpa-kws-mobile`.

**Action**

1. Delete `android/app/src/main/assets/sherpa-kws-mobile/`.
2. Delete `WakeModelMetadata.kt`, `WakeConfig.kt`, `AlwaysOnVoiceEngine.kt`, `AudioFrontend.kt`, `LightweightVad.kt` if they are not used by push-to-talk capture. Verify each symbol first.
3. Remove the corresponding wake-word package assets from `modules/expo-voice-service` and any config plugin (search `sherpa-kws-mobile` across the repo).
4. Keep the public Expo module methods returning `false` for API compatibility, or remove them together with their JS declarations.

**Saving:** 12.06 MB compressed / 13.48 MB uncompressed.

#### B1b. Hexagon HTP assets — 2.36 MB compressed

**Evidence**

- `assets/ggml-hexagon/libggml-htp-v{73,75,79,81,85}.so`.
- `RNLlama.java` only uses them when `hasHexagon` is true and the OpenCL+Hexagon variant is loaded.
- The current build is `CPU-only` ("Hexagon SDK not found — building CPU-only").
- The NPU path is also backed by a non-functional download stub.

**Action**

- Patch `node_modules/llama.rn/android/build.gradle` to make the HTP asset sync opt-in:

  ```groovy
  def syncHexagonAssets = (project.findProperty("rnllamaSyncHexagonAssets") ?: "false").toBoolean()
  if (appProject != null && syncHexagonAssets) { ... }
  ```

- Set `rnllamaSyncHexagonAssets=false` in `android/gradle.properties`.
- Delete `android/app/src/main/assets/ggml-hexagon/`.
- Remove `android/app/src/main/assets/ggml-hexagon` from git.

**Saving:** 2.36 MB compressed / 4.01 MB uncompressed, plus a preBuild task.

#### B1c. Stale tracked JS bundle

`android/app/src/main/assets/index.android.bundle` (3.4 MB) is tracked in git but regenerated by Gradle. It is not the file that ends up in the APK (the generated 4.1 MB bundle wins), but it causes merge ambiguity and bloats the repo.

**Action**

1. `git rm --cached android/app/src/main/assets/index.android.bundle`.
2. Add `android/app/src/main/assets/index.android.bundle` to `.gitignore`.
3. Verify the release APK still contains the generated bundle.

---

### B2. Compress the Hermes bundle — ~2 MB

`react.enableBundleCompression` is already wired in `android/app/build.gradle` but defaults to `false`, and `assets/index.android.bundle` is stored uncompressed (4.10 MB compressed == 4.10 MB uncompressed).

Add:

```properties
android.enableBundleCompression=true
```

**Trade-off:** compressed bundles cannot be memory-mapped; startup does a decompression pass. Hermes bytecode is usually still fast to inflate. Measure cold start on a mid-range device.

**Saving:** ~1.5–2.5 MB. Measure the actual compressing ratio; Hermes bytecode does not compress as well as source.

---

### B3. Reduce native library footprint

#### B3a. Disable FFmpeg — ~1.3 MB

Sherpa-onnx links FFmpeg for `convertAudioToWav16k`, `convertAudioToFormat`, and non-WAV `decode`.

Repository search found **no call sites** for those APIs in `src/`, `modules/`, or Kotlin. Recording is already 16 kHz PCM (`AudioCaptureManager.sampleRate = 16_000`, `AudioFrontend` asserts 16 kHz). Imported audio files are the only possible consumer.

**Action**

```properties
sherpaOnnxDisableFfmpeg=true
```

Then verify:

1. Push-to-talk STT still works (live 16 kHz PCM path).
2. TTS playback still works.
3. Importing a `.m4a`/`.mp3` file either works through another path or fails with a clear user-facing error.
4. `libopus.so` / `libshine.so` are only removed if they are not needed by the audio recorder; check `expo-av`/`react-native-audio-api` dependencies first.

**Saving:** ~1.30 MB compressed / ~3.10 MB uncompressed.

#### B3b. Disable libarchive — ~0.35 MB

`sherpaOnnxDisableLibarchive=true` removes `libarchive.so`. This disables `extractTarBz2`. Confirm that model downloads use `.gguf`/`.onnx` files rather than `.tar.bz2` archives before enabling.

**Saving:** ~0.35 MB.

#### B3c. Unbundle MLKit OCR — ~5.4 MB

`modules/expo-agent-tools/android/build.gradle` uses:

```groovy
implementation "com.google.mlkit:text-recognition:16.0.1"
```

That bundles `libmlkit_google_ocr_pipeline.so` (4.20 MB compressed) plus OCR models (1.21 MB).

Switch the release variant to the Play Services version:

```groovy
implementation "com.google.android.gms:play-services-mlkit-text-recognition:19.0.1"
```

**Trade-off:** OCR requires Google Play Services and may download a model on first use. Devices without GMS lose OCR.

**Saving:** ~5.4 MB compressed.

**Recommendation:** do this in the full flavour; keep the bundled MLKit build for an "offline/enterprise" flavour if GMS-free operation is required.

#### B3d. Trim ONNX Runtime QNN (advanced, optional)

`libonnxruntime.so` is 20.52 MB uncompressed. The prebuilt includes the Qualcomm QNN execution provider (`onnxruntime-1.24.4-qnn2.43.1...`). The NPU path is currently non-functional, so the QNN provider is unused weight.

Options, in increasing risk:

1. Ask the sherpa-onnx maintainer for a CPU/NNAPI-only ONNX Runtime build for arm64.
2. Build ONNX Runtime with `--use_qnn=off --use_nnapi=on` and match the ABI/version expected by `libsherpa-onnx-jni.so`.
3. Ship the QNN build only in the full flavour.

**Potential saving:** ~2–4 MB compressed. Do not start this before the simpler wins are verified.

---

### B4. Code and resource shrinking

- Keep `minifyEnabled` and `shrinkResources` enabled.
- Add release-only ProGuard rules for reflection-based code if R8 removes anything needed. Verify the existing `proguard-rules.pro` covers llama.rn, sherpa-onnx JNI callbacks, MLKit, and Expo modules.
- `assets/com/tom_roush/**` (1.54 MB) comes from PDFBox. If the app only extracts text from PDFs, evaluate `pdfbox-android` resource trimming (drop unused CMaps/fonts) or a lighter PDF text extractor.
- `test_wavs/` is not in the APK, but remove it from the repo if unused.
- `androidResources.ignoreAssetsPattern` already excludes VCS metadata; no further gain there.

---

### B5. Packaging mode and installed size

Historical baseline used `useLegacyPackaging true`, which means:

```
installed ≈ APK file + extracted native libraries + app data/models
```

The in-flight working tree now reads the value from `expo.useLegacyPackaging`, which is `false`:

```
installed ≈ APK file (native libs stored uncompressed) + app data/models
```

With `false`, the installed total drops because libraries are not stored twice, but the **APK download grows substantially** (native libs are no longer deflated). For a direct-APK distribution this is usually the wrong trade. For Play, the download is compressed in transit but the installed APK still contains uncompressed libs.

**Recommendation**

- For the direct APK, set `expo.useLegacyPackaging=true` and keep `useLegacyPackaging` property-driven. This preserves the smallest download and keeps the size projection in B6 valid.
- Reduce libraries structurally (B1–B3) rather than changing packaging flags.
- If installed size is the priority, publish through an AAB and let Play handle per-device delivery; do not hand out the universal APK.
- Document the chosen value in both files. Do not leave the two properties contradictory.
- AGP 9 rejects the Groovy method-call form (`useLegacyPackaging value`); use `useLegacyPackaging = value`.

---

### B6. Staged size projection

All values in MB, compressed APK, arm64 only.

| Stage | Change | Δ | Cumulative |
|---|---|---:|---:|
| 0 | Measured baseline | — | 56.59 |
| 1 | Remove wake-word ONNX assets | −12.06 | 44.53 |
| 2 | Remove Hexagon HTP assets and sync | −2.36 | 42.17 |
| 3 | Enable Hermes bundle compression | −2.00 | 40.17 |
| 4 | Disable FFmpeg + libarchive | −1.65 | 38.52 |
| 5 | Unbundle MLKit OCR (Play Services) | −5.41 | 33.11 |
| 6 | R8/resource/PDFBox cleanup (estimate) | −0.6 | 32.51 |
| 7 | Swap generic llama for OpenCL variant (Phase C) | ~0 to +4.8 | 32.5–37.3 |

**Full-featured result: ~32–33 MB** if the OpenCL variant replaces the generic library; ~37 MB if both are kept for maximum device compatibility.

> Note: dropping FFmpeg and libarchive is only safe after runtime verification. If they are required, add them back (+1.65 MB).

---

### B7. How to reach <20 MB

The native engines are the floor:

| Component | Compressed MB |
|---|---:|
| llama + OpenCL | ~4.8 |
| sherpa-onnx + ONNX Runtime (incl. FFmpeg/libarchive) | ~13.0 |
| MLKit OCR | ~5.4 (already removed above) |
| RN core, Hermes, C++ runtime, dex, resources, bundle | ~12–14 |
| **Total** | **~33** |

Removing dead assets and compressing the bundle gets to ~33 MB. To go below 20 MB you must remove one of the two large native stacks.

#### Option 1 — Lite flavour (recommended if <20 MB is a hard requirement)

Remove the **local speech stack**: sherpa-onnx, ONNX Runtime, FFmpeg, libarchive.

- Keep: local llama LLM, OpenCL GPU, OCR (unbundled), PDF, all agent features.
- Replace: STT with Android `SpeechRecognizer` or a cloud STT; TTS with Android `TextToSpeech` or cloud TTS.
- Estimated APK: **19–21 MB** (includes the OpenCL llama variant).
- Feature impact: offline voice input/output is lost. Everything else remains.
- Implementation: product flavours `lite` and `full`, separate `applicationId` suffixes, or two Gradle flavours with `exclude` rules for the sherpa dependency. The JS layer already has `SpeechEngineFactory`, so adding a `SystemSpeechEngineAdapter` is a contained change.

#### Option 2 — Dynamic feature / Play Asset Delivery

Move the speech stack into an on-demand dynamic feature module.

- Base APK ~20–22 MB.
- Speech downloaded on first use (~15–20 MB).
- Native libraries in a dynamic feature can be loaded after the split is installed, but React Native autolinking does not support this out of the box. This is a multi-week change and Play-only.
- Not recommended for direct-APK distribution.

#### Option 3 — Single full APK, accept ~33 MB

The best engineering trade-off if offline speech is a product requirement.

- 42% smaller than today.
- No functionality loss.
- Installed size drops from ~134 MB (excluding models) to ~105 MB.

#### Option 4 — Drop the local LLM instead

Removing llama + OpenCL gives ~28 MB, not <20 MB, and destroys the core offline-AI value proposition. Rejected.

**Decision required:** confirm whether "<20 MB" means *APK download* or *installed size*, and whether offline STT/TTS is a hard requirement. Without that decision, Stage 5 is where the plan stops.

---

## 5. Workstream C — GPU acceleration

### C1. Root cause chain

The GPU is not "available but unselectable". It is **not present in the binary at all**:

1. `android/gradle.properties` sets `rnllamaVariants=rnllama`, which builds only the generic CPU variant.
2. `android/app/build.gradle` explicitly excludes every optimized variant, including `librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so` and its JNI wrapper.
3. The APK audit confirms only `librnllama.so` (generic) and `librnllama_jni.so` are packaged.
4. `RNLlama.java` only tries the OpenCL JNI library when **all** of these are true:
   `hasDotProd && hasI8mm && hasHexagon && hasAdreno`. Most Adreno devices fail `hasHexagon`, and the library is absent anyway.
5. `getBackendDevicesInfo()` therefore reports no GPU device.
6. `HardwareAccelerationDetector` correctly sets `hasGpuDevice = false`.
7. `useHardwareBackends` computes `hasGpu = false`, and the settings UI renders the GPU option as unavailable.
8. `BackendDownloadManager` offers a fake "download GPU backend" flow with placeholder URLs and no extraction. It cannot fix the missing library.

So the UI is behaving correctly given the build. Fix the build and the loader first.

### C2. Build and ship the OpenCL variant

**Good news (verified in the working tree):** `node_modules/llama.rn/android/src/main/jniLibs/arm64-v8a/librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so` already exists (16.0 MB) and exports both OpenCL and Hexagon symbols:

```
T ggml_backend_opencl_reg
T ggml_backend_opencl_init
T ggml_backend_is_opencl
```

So the OpenCL library does **not** need to be compiled from source for the first iteration. The JNI wrapper (`librnllama_jni_*`) is always compiled from source by `node_modules/llama.rn/android/src/main/CMakeLists.txt`; it is small (~0.8 MB) and links against the prebuilt.

**Configuration**

```properties
rnllamaBuildFromSource=false
rnllamaVariants=rnllama,rnllama_v8_2_dotprod_i8mm_hexagon_opencl
rnllamaSyncHexagonAssets=false   # add in Phase B1b
```

**Packaging**

In `android/app/build.gradle`:

- Remove the two excludes for `librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so` and `librnllama_jni_v8_2_dotprod_i8mm_hexagon_opencl.so`.
- Keep excludes for `librnllama_v8*`, `librnllama_v8_2*`, `librnllama_v8_2_i8mm*`, and `librnllama_v8_2_dotprod_i8mm*` (unless you decide to keep a non-OpenCL fast CPU fallback).
- Verify the final APK contains exactly the intended set:

  ```powershell
  python -c "import zipfile; z=zipfile.ZipFile(r'android/app/build/outputs/apk/release/app-release.apk'); [print(i.filename, i.compress_size) for i in z.infolist() if 'rnllama' in i.filename]"
  ```

**Expected size:** appending the OpenCL `.so` + its JNI wrapper adds ~5–6 MB compressed because the generic CPU library is kept as a fallback. Replacing the generic library with the OpenCL one is possible but leaves no fallback for devices where OpenCL fails to initialise.

**Risk — prebuilt vs current source:** the npm prebuilts are dated 2026-10-22 and the earlier build forced `rnllamaBuildFromSource=true` because of "Barbet arch + completion-loop" changes. Before release, verify the prebuilt:

1. Loads the app's default GGUF and generates coherent output.
2. Supports the same completion/embedding/multimodal entry points the app uses.
3. Produces the same token counts as the current source-built `librnllama.so` for a fixed prompt at temperature 0.

If any check fails, use the "vendor the current source build" recipe below instead.

**Fallback recipe (vendor our own build)**

```powershell
cd node_modules/llama.rn/android
# temporary local override:
#   rnllamaBuildFromSource=true
#   rnllamaVariants=rnllama_v8_2_dotprod_i8mm_hexagon_opencl
.\gradlew.bat :llama.rn:assembleRelease --offline --console=plain
```

Collect:

```
node_modules/llama.rn/android/build/intermediates/cxx/RelWithDebInfo/*/obj/arm64-v8a/librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so
```

Copy it to `android/prebuilt/llama/arm64-v8a/` and have `scripts/prepare-llama-prebuilt.mjs` place it in `node_modules/llama.rn/android/src/main/jniLibs/arm64-v8a/`. The JNI wrapper does not need to be vendored.

### C3. Patch the native loader

In `node_modules/llama.rn/android/src/main/java/com/rnllama/RNLlama.java`, replace the strict gate:

```java
// current
if (hasDotProd && hasI8mm && hasHexagon && hasAdreno) {
```

with:

```java
// proposed
if (hasDotProd && hasI8mm && hasAdreno) {
```

and keep the existing fallback chain. Rationale: the OpenCL variant does not need a Hexagon SDK; it only needs Adreno OpenCL. Hexagon support can be layered back later for NPU work.

Also add diagnostics so the chosen library is visible:

```java
Log.i(TAG, "Loaded llama library: " + loadedLib
    + " (dotprod=" + hasDotProd + ", i8mm=" + hasI8mm
    + ", adreno=" + hasAdreno + ", hexagon=" + hasHexagon + ")");
```

Expose the loaded library name through the existing `nativeSetLoadedLibrary` path so the JS diagnostics screen can display it.

**Mali / PowerVR:** llama.cpp's Android OpenCL backend uses Adreno-specific kernels (`GGML_OPENCL_USE_ADRENO_KERNELS`). Do not advertise GPU on Mali in this release. `HardwareAccelerationDetector` already has `KNOWN_GPU_PATTERNS` including `mali`; keep it for display, but gate the *backend* on Adreno + successful OpenCL device enumeration. If Mali support becomes a requirement, the correct path is the Vulkan backend, which this llama.rn build does not currently expose.

**CPU-generation caveat:** the OpenCL library is compiled with `-march=armv8.2-a+dotprod+i8mm`. The loader therefore also requires `hasI8mm`, which arrived with Cortex-A78/X1-class cores (Snapdragon 888 and newer). A Snapdragon 855/865 has Adreno but no i8mm, so it will not load this variant. If those devices matter:

- Add a second OpenCL target compiled with `+dotprod` only (no `i8mm`) and extend the loader chain, or
- Accept CPU on those devices and state the minimum SoC in the release notes.

Do not remove the `hasI8mm` check without rebuilding the library; the compiler may emit i8mm instructions that crash older CPUs.

### C4. Fix detection, telemetry, and UI

#### C4a. `HardwareAccelerationDetector`

Current logic marks GPU available only when `getBackendDevicesInfo()` returns a GPU device, or when the fake `BackendDownloadManager.isBackendInstalled('GPU')` marker exists. With the OpenCL library shipped, the first condition becomes true automatically.

Changes:

1. Remove the `BackendDownloadManager.isBackendInstalled('GPU')` and `'NPU'` overrides. A directory marker must never make a backend "available".
2. Add a `gpuBuildAvailable` probe:
   - If `getBackendDevicesInfo()` returns no GPU device but the device SoC is Qualcomm/Adreno, report `reasonNoGPU: 'OpenCL build not loaded'`, not "GPU not supported".
3. Use `DeviceCapabilityService.physicalGpuName` for display; do not hardcode "Qualcomm Adreno GPU".
4. Keep CPU as the always-available fallback.

#### C4b. `useInferenceTelemetryStore`

The store currently defaults to GPU/OpenCL labels regardless of what actually loaded. Make the active backend a *result*, not a default:

- Initial state: `activeBackend = 'CPU'`, `backendName = 'CPU'`.
- After `initLlama`/first token, read the runtime's actual backend and device list, then set `activeBackend` and `backendName`.
- If the user prefers GPU but zero layers were offloaded, show `CPU (GPU requested, fallback)` and record `reasonNoGPU`.

#### C4c. `NativeLlamaRuntime`

The fallback chain already tries non-CPU backends even when detection is uncertain, which is good. Add:

- Log the requested and actual `n_gpu_layers`.
- After init, call `getBackendDevicesInfo()` and record the device name.
- If `candidate.type === 'GPU'` and `n_gpu_layers > 0` but the runtime reports no GPU buffer/device, treat it as a failed GPU attempt and continue the chain.
- Add a one-time benchmark (prompt + 20 generated tokens) to compare CPU and GPU tokens/s for the diagnostics screen.

#### C4d. `BackendDownloadScreen` / `HardwareServicesScreen`

- Delete the fake GPU/NPU download UI and the `BackendDownloadManager` GPU/NPU package records. They advertise a 25–30 MB download that does not exist.
- Replace with a hardware status panel:
  - SoC, CPU features (`dotprod`, `i8mm`, `fp16`), GPU name, loaded llama library, available devices.
  - Backend selector: `Auto`, `GPU`, `CPU`. Disable `GPU` when unavailable and show the exact reason.
  - "Test acceleration" button that runs a short generation and reports tokens/s and offloaded layers.
- Keep the NPU entry hidden until a real Hexagon build exists.

#### C4e. `HardwareServicesScreen`

The segmented control currently exposes `GPU` and `NPU` unconditionally. Pass `hasGpu`/`hasNpu` and a reason string into the control; render disabled options with an explanation instead of letting the user select something that silently falls back.

---

## 6. Verification plan

### 6.1 Build

```powershell
cd android

# Warm no-change
.\gradlew.bat :app:assembleRelease --offline --console=plain

# JS-only
# edit a TSX file, then run the same command

# Clean, for release validation only
.\gradlew.bat clean
.\gradlew.bat :app:assembleRelease --offline --console=plain --profile
```

Acceptance:

- No `Hard link ... failed` lines.
- No `Building rnllama variants` line unless the escape hatch is enabled.
- Sherpa CMake configures only `arm64-v8a`.
- `:app:createBundleReleaseJsAndAssets` is `UP-TO-DATE` on the second run.

### 6.2 Size

```powershell
# APK entry audit
python -c "import zipfile; z=zipfile.ZipFile(r'android/app/build/outputs/apk/release/app-release.apk'); rows=[(i.filename,i.file_size,i.compress_size) for i in z.infolist()]; print('compressed MB', round(sum(r[2] for r in rows)/1048576,2)); print('uncompressed MB', round(sum(r[1] for r in rows)/1048576,2))"

# AAB audit with the existing budget
python scripts/audit_android_bundle.py android/app/build/outputs/bundle/release/app-release.aab --baseline android/size-baseline.json
```

Add `scripts/audit_apk.py` (or extend the existing script with `--apk`) so CI can fail when:

- Full APK > 34 MB.
- Lite APK > 20 MB.
- Any removed asset returns (wake-word ONNX, HTP libraries, stale bundle).

Update `android/size-baseline.json` after each accepted stage. Do not update it as part of the same commit that changes the build; keep the baseline change reviewable.

### 6.3 Functional regression suite

```powershell
npm run typecheck
npm run lint
npm test
```

Manual/on-device checks:

1. Fresh install, first launch, model download, chat completion.
2. Push-to-talk STT (live microphone) and TTS playback.
3. Document import + OCR + PDF text extraction.
4. Agent tools: SMS, contacts, calendar, notifications.
5. Background/foreground transitions; no crash from removed wake-word classes.
6. Low-memory device: model load and generation.
7. Airplane mode: local STT/TTS/LLM still work (full flavour).

### 6.4 GPU-specific checks

| Device class | Expected result |
|---|---|
| Snapdragon 8 Gen 1/2/3 (Adreno) | `getBackendDevicesInfo()` lists a GPU; GPU option enabled; `n_gpu_layers > 0`; tokens/s improves over CPU |
| Snapdragon 7-series (Adreno) | Same, possibly fewer layers |
| Dimensity/Exynos (Mali) | GPU option disabled with reason "OpenCL acceleration is not supported on this GPU"; CPU works |
| Emulator (x86_64) | GPU option disabled; CPU works; app still installs (arm64-only APK will not install on x86_64 emulator; use a physical device or build a debug x86_64 variant) |
| Snapdragon without Hexagon SDK build | GPU works; NPU hidden |

Diagnostics to capture:

```powershell
adb logcat -c
adb logcat -s RNLlama:V ReactNativeJS:V
adb shell dumpsys meminfo com.localagent
```

Record for each device:

- Loaded llama library name.
- `getBackendDevicesInfo()` output.
- Requested vs actual `n_gpu_layers`.
- Prompt eval and generation tokens/s on CPU vs GPU.
- Peak RSS.

---

## 7. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Vendored `librnllama.so` drifts from source | Wrong inference behaviour, crashes | CI rebuild job keyed on llama.rn version + patch hash; SHA-256 verification in `postinstall`; keep `-PrnllamaBuildFromSource=true` escape hatch |
| OpenCL variant crashes on some Adreno drivers | App crash on launch | Gate loading on Adreno + successful device enumeration; keep the generic CPU library; catch `UnsatisfiedLinkError`; soak test across GPU generations |
| Mali users see a disabled GPU option | Perceived regression | Clear reason text; do not advertise unsupported acceleration; plan Vulkan as a separate project |
| MLKit unbundled requires Play Services | OCR unavailable on GMS-free devices | Ship bundled MLKit in the full/enterprise flavour; unbundle only lite |
| FFmpeg removal breaks imported audio | Feature regression | Verify the import path first; keep FFmpeg if any non-WAV decode is used |
| Removing wake-word classes breaks Expo module API | JS runtime error | Keep module methods returning `false`, or remove JS declarations in the same change |
| `useLegacyPackaging` change increases download | Users on slow networks | Keep legacy packaging for direct APK; publish AAB for Play |
| Configuration cache breaks Expo/RN plugins | Build failure | `problems=warn`, measure, disable in CI if unstable |
| `releaseLocal` ships unminified code by mistake | Security/performance | Separate build type, debug signing only, CI guard that release artifacts come from `assembleRelease`/`bundleRelease` |
| Removing `expo-dev-client` from production | Dev tooling loss | Move to `devDependencies`; keep a development build flavour |

---

## 8. Execution order and estimates

| # | Task | Effort | Depends on | Expected result |
|---|---|---|---:|---|
| 1 | Add build/size measurement scripts | 0.5 day | — | Reproducible numbers |
| 2 | Vendor current llama build, disable from-source | 1 day | 1 | −3–5 min/build |
| 3 | Single-ABI sherpa patch | 0.5 day | 1 | −2–3 min/build |
| 4 | Gradle config cache + workers + hardlink fix | 0.5 day | 1 | −30–60 s/build |
| 5 | `releaseLocal` lane | 0.5 day | 2–4 | 30–45 s inner loop |
| 6 | Remove wake-word assets and Hexagon assets | 1 day | 1 | −14.4 MB APK |
| 7 | Bundle compression + FFmpeg/libarchive flags | 0.5 day | 6 | −3.5 MB APK |
| 8 | Unbundle MLKit OCR | 1 day | 6 | −5.4 MB APK |
| 9 | R8/PDFBox/resource cleanup | 1 day | 6–8 | −0.5–1 MB |
| 10 | Build and vendor OpenCL variant | 1–2 days | 2 | GPU binary present |
| 11 | Loader + detection + UI + telemetry fixes | 2–3 days | 10 | GPU selectable on Adreno |
| 12 | Device test matrix and benchmarks | 2 days | 11 | Verified acceleration |
| 13 | Lite/full flavour decision and implementation | 3–5 days | 6–9 | <20 MB lite APK (optional) |
| 14 | CI pipeline update + size gates | 1 day | all | Prevent regressions |

**Critical path to the three headline outcomes:**

- Build time: tasks 1 → 2 → 3 → 4 → 5.
- Size: tasks 1 → 6 → 7 → 8 → 9.
- GPU: tasks 1 → 2 → 10 → 11 → 12.

Tasks 6–9 and 10–12 can run in parallel with separate owners.

---

## 9. Acceptance criteria

### Build

- [ ] No-change `assembleRelease` ≤ 30 s on the current laptop.
- [ ] JS-only change ≤ 150 s (≤ 90 s with `releaseLocal`).
- [ ] Native/Kotlin change ≤ 3 min.
- [ ] Clean release build ≤ 6 min.
- [ ] If a JS-only change must be ≤ 30 s, prove it with the A0 harness or redefine the SLA to "no-change build".
- [ ] `--profile` shows llama and sherpa compilation are no longer in the top tasks for ordinary builds.
- [ ] No cross-volume hard-link failures in the log.

### Size

- [ ] Full release APK ≤ 33 MB compressed.
- [ ] Full release APK contains no wake-word ONNX files and no `ggml-hexagon` assets.
- [ ] JS bundle is compressed in the APK.
- [ ] `scripts/audit_android_bundle.py` passes against an updated baseline.
- [ ] Installed size (excluding models) ≤ 105 MB and reported separately from model storage.
- [ ] Settings shows a storage breakdown: APK, native libs, models, cache.
- [ ] (Optional) Lite APK ≤ 20 MB with documented feature differences.

### GPU

- [ ] Release APK contains the OpenCL llama library and its JNI wrapper.
- [ ] On an Adreno device, the GPU option is enabled and selectable.
- [ ] Selecting GPU produces `n_gpu_layers > 0` and a measurable tokens/s improvement.
- [ ] On a Mali device, GPU is disabled with a clear reason; CPU remains functional.
- [ ] No fake download flow remains in the UI.
- [ ] CPU fallback works when GPU initialization fails.
- [ ] Diagnostics screen shows loaded library, device list, and active backend truthfully.

---

## Appendix A — Files that will change

| File | Change |
|---|---|
| `android/gradle.properties` | Build flags, `sherpaOnnxAbis`, `rnllamaVariants`, `rnllamaSyncHexagonAssets`, bundle compression |
| `android/app/build.gradle` | Packaging excludes, `releaseLocal` build type, `useLegacyPackaging` unification |
| `node_modules/llama.rn/android/gradle.properties` (patched) | Remove forced `rnllamaBuildFromSource=true` |
| `node_modules/llama.rn/android/build.gradle` (patched) | Opt-in HTP asset sync |
| `node_modules/llama.rn/android/src/main/java/com/rnllama/RNLlama.java` (patched) | Relax OpenCL gate, add diagnostics |
| `node_modules/react-native-sherpa-onnx/android/build.gradle` (patched) | Configurable ABI list |
| `android/app/src/main/assets/sherpa-kws-mobile/` | Delete |
| `android/app/src/main/assets/ggml-hexagon/` | Delete |
| `android/app/src/main/assets/index.android.bundle` | Untrack, ignore |
| `modules/expo-agent-tools/android/build.gradle` | MLKit Play Services variant |
| `modules/expo-voice-service/.../ExpoVoiceServiceModule.kt` | Keep wake-word stubs, remove dead classes |
| `src/engine/ai/HardwareAccelerationDetector.ts` | Real GPU detection, remove marker overrides |
| `src/engine/ai/BackendDownloadManager.ts` | Remove fake GPU/NPU packages |
| `src/engine/ai/NativeLlamaRuntime.ts` | Actual backend reporting, GPU acceptance |
| `src/features/settings/hooks/useHardwareBackends.ts` | `hasGpu`/reason plumbing |
| `src/presentation/screens/settings/HardwareServicesScreen.tsx` | Disabled states + diagnostics |
| `src/presentation/screens/settings/BackendDownloadScreen.tsx` | Replace download UI with status |
| `src/state/useInferenceTelemetryStore.ts` | CPU default, result-driven labels |
| `scripts/prepare-llama-prebuilt.mjs` | New |
| `scripts/build-release.ps1` | New |
| `scripts/audit_apk.py` | New or extend existing |
| `patches/llama.rn+0.13.0-rc.8.patch` | New |
| `patches/react-native-sherpa-onnx+0.4.4.patch` | New |
| `android/size-baseline.json` | Update after accepted stages |
| `.github/workflows/android-apk.yml`, `android-size.yml` | Caching, single build, size gates |

## Appendix B — Commands cheat sheet

```powershell
# Build release APK
cd android
.\gradlew.bat :app:assembleRelease --offline --console=plain

# Build with profile
.\gradlew.bat :app:assembleRelease --offline --console=plain --profile

# Force llama from source (escape hatch)
.\gradlew.bat :app:assembleRelease --offline -PrnllamaBuildFromSource=true

# Build OpenCL variant only (one time)
.\gradlew.bat :llama.rn:assembleRelease --offline `
  -PrnllamaBuildFromSource=true `
  -PrnllamaVariants=rnllama_v8_2_dotprod_i8mm_hexagon_opencl

# Inspect llama libraries in the APK
python -c "import zipfile; z=zipfile.ZipFile(r'android/app/build/outputs/apk/release/app-release.apk'); [print(i.filename, i.compress_size) for i in z.infolist() if 'rnllama' in i.filename]"

# Inspect all large entries
python -c "import zipfile; z=zipfile.ZipFile(r'android/app/build/outputs/apk/release/app-release.apk'); rows=[(i.filename,i.file_size,i.compress_size) for i in z.infolist()]; [print('%7.2f %7.2f %s'%(c/1048576,u/1048576,n)) for n,u,c in sorted(rows,key=lambda r:-r[2])[:30]]"

# AAB size gate
python scripts/audit_android_bundle.py android/app/build/outputs/bundle/release/app-release.aab --baseline android/size-baseline.json

# Device storage breakdown
adb shell pm path com.localagent
adb shell du -sh /data/app/~~*/com.localagent-*
adb shell du -sh /data/data/com.localagent/files/models

# GPU diagnostics
adb logcat -c
adb logcat -s RNLlama:V ReactNativeJS:V
```

## Appendix C — Why the 30-second target needs a definition

The measured build has 586 tasks. Even when 546 are up-to-date, 40 tasks execute and take 10 minutes because those tasks are C++ compilation. Removing the two largest compilations (llama and three sherpa ABIs) is what turns minutes into seconds.

A clean release build still has to:

1. Configure ~40 Gradle projects.
2. Compile the React Native app module and codegen JNI.
3. Compile the llama JNI wrapper.
4. Compile the sherpa JNI wrapper for arm64.
5. Bundle the JS with Metro and Hermes.
6. Run R8 and resource shrinking.
7. Package and sign the APK.

On a 4-core/8-thread laptop, steps 2–4 and 5–6 do not fit in 30 seconds together. A no-change build and a `releaseLocal` JS-only build do. That is the honest interpretation of the requirement, and it is achievable with this plan.

## Appendix D — Verification log (2026-11-12)

| Check | Result |
|---|---|
| Baseline release build | `BUILD SUCCESSFUL in 10m 14s`, `ELAPSED_SECONDS=615.6`, 586 tasks, 40 executed |
| APK total | 56.59 MB compressed, 118.52 MB uncompressed, 1,161 entries |
| Wake-word assets | 12.06 MB compressed / 13.48 MB uncompressed |
| Hexagon assets | 2.36 MB compressed / 4.01 MB uncompressed |
| MLKit OCR | 4.20 MB lib + 1.21 MB models = 5.41 MB compressed |
| JS bundle | 4.10 MB stored uncompressed |
| `librnllama.so` prebuilt | 12,670,504 bytes, SHA-256 `88587881D7E6633F57A79D31E30090387438368B2BB317B418161A57CB3EB080` |
| `librnllama.so` source build | SHA-256 `E6AF085F…` / `7D17621A…` (differs from prebuilt) |
| OpenCL prebuilt | `librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so`, 16,021,648 bytes; exports `ggml_backend_opencl_reg`, `ggml_backend_opencl_init`, `ggml_backend_is_opencl`, plus Hexagon/HTP symbols |
| Configuration cache | Fails in `:react-native-sherpa-onnx:downloadNativeLibsIfNeeded`: `Invocation of 'file' references a Gradle script object from a Groovy closure at execution time` |
| AGP 9 ProGuard | `getDefaultProguardFile('proguard-android.txt')` rejected; fixed by defaulting to `proguard-android-optimize.txt` |
| AGP 9 packaging DSL | `useLegacyPackaging value` fails with `Value is null`; use `useLegacyPackaging = value` |
| Wake word | `startWakeWordDetection()` returns `false`; `AlwaysOnVoiceEngine` has no instantiation sites |

This log should be updated after each phase with the new build time, APK size, and device result.
