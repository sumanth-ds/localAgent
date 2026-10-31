# Release & Deployment Runbook

**Document ID:** DOC-OPS-009  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Release Engineering & DevOps Lead  
**Classification:** Operations Runbook  
**Build System:** EAS Build (`eas-cli`) / Expo Development Build  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Release Ops Group | EAS build configuration (`eas.json`), Gradle signing, AAB artifact bundling, and staged Play Store rollout. |

---

## 1. EAS Build Configuration (`eas.json`)

```json
{
  "cli": {
    "version": ">= 12.0.0"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "android": {
        "gradleCommand": ":app:assembleDebug"
      }
    },
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    },
    "production": {
      "android": {
        "buildType": "app-bundle"
      }
    }
  }
}
```

---

## 2. Production Build & Packaging Checklist
1. **Prebuild Generation:** `npx expo prebuild --clean` verifies all config plugins inject native manifest elements properly.
2. **R8 / Proguard Optimization:** Obfuscates Java/Kotlin code, preserves JNI method signatures for `libllama_engine.so`.
3. **Cryptographic Signing:** Release variants require a dedicated keystore; Gradle rejects a release build if one is not configured or the keystore file is missing. For local builds, provide `android/keystore.properties` (ignored by Git) with `storeFile=app/kvoice-release.keystore`, `storePassword`, `keyAlias`, and `keyPassword`, or supply the `android.injected.signing.*` Gradle properties / corresponding `ANDROID_RELEASE_*` environment variables. Protect and back up the local keystore; losing it prevents updates signed with that key. EAS Build injects remote credentials through its generated `android/app/eas-build.gradle`; configure or verify those with `eas credentials` before building. Never use the public debug key for release distribution, and verify resulting artifact signatures.
4. **Staged Rollout:** 1% $\rightarrow$ 5% $\rightarrow$ 25% $\rightarrow$ 100% rollout schedule.
