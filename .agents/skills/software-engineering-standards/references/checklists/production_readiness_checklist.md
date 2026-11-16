# Production Readiness Review Checklist

Use this checklist before merging PRs or creating release builds (`build:prod`):

## 1. Build Reproducibility & Bundling
- [ ] **Clean Production Build**: Does `npm run build:prod` or `eas build` compile with 0 errors?
- [ ] **No Development Code in Release**: Are `console.debug`, test mocks, and `SimulationModeBanner` disabled in release builds?
- [ ] **Model Assets Check**: Are multi-gigabyte GGUF models excluded from Android assets / APK bundle?
- [ ] **AAB Size Budget**: Is the base APK/AAB size within normal distribution limits (< 50MB before model downloads)?

## 2. Platform & OS Compliance
- [ ] **Target Android SDKs**: Verified compatible with Android 8.0 (API 26) through Android 15 (API 35)?
- [ ] **Permission Rationales**: Are in-app permission rationale dialogs shown before requesting OS permissions?
- [ ] **Foreground Service Transparency**: Does background voice listening display an ongoing system notification?
- [ ] **Memory Trim Handlers**: Are `onTrimMemory` hooks tested to prevent OS-level process kills?

## 3. Data Integrity & Migration
- [ ] **Database Schema Migrations**: Are SQLite database schema changes versioned and non-destructive?
- [ ] **Encrypted Storage Active**: Is SQLCipher database encryption confirmed active with key in Android Keystore?
- [ ] **Secure Store Functional**: Are all sensitive credentials stored via `expo-secure-store`?

## 4. Rollback & Fault Tolerance
- [ ] **Corrupt Model Recovery**: If a downloaded GGUF file fails SHA-256 validation, does the app quarantine it and prompt re-download?
- [ ] **Network Loss Resilience**: Do model downloads resume cleanly after network disconnection via WorkManager?
- [ ] **Crash-Free Degradation**: If GPU acceleration fails, does inference fall back to CPU without a fatal crash?

---

**Production Readiness Sign-Off**:
- **Release Engineer**: AI Coding Agent / Staff Engineer
- **Status**: [ ] Production Ready  [ ] Blocked
- **Readiness Notes**:
