# Dependency and Third-Party Management Standards

## 1. The 9-Point Dependency Evaluation Protocol

Before adding any new dependency to `package.json` or Android `build.gradle`, you must evaluate it against this mandatory checklist:

```text
┌────────────────────────────────────────────────────────┐
│ Dependency Evaluation Protocol                         │
├────┬───────────────────────┬───────────────────────────┤
│ 1  │ Existing Capabilities │ Does an existing package  │
│    │                       │ already solve this?       │
├────┼───────────────────────┼───────────────────────────┤
│ 2  │ Offline Support       │ Can it work 100% offline  │
│    │                       │ without network pings?    │
├────┼───────────────────────┼───────────────────────────┤
│ 3  │ License Compliance    │ Is it permissive (MIT,    │
│    │                       │ Apache 2.0, BSD-3)?       │
├────┼───────────────────────┼───────────────────────────┤
│ 4  │ Bundle / APK Impact   │ Does it add bloat to JS   │
│    │                       │ bundle or Android AAB?    │
├────┼───────────────────────┼───────────────────────────┤
│ 5  │ Maintenance Status    │ Was it updated recently?  │
│    │                       │ Active maintainer base?   │
├────┼───────────────────────┼───────────────────────────┤
│ 6  │ Security & CVE History│ Are there known critical  │
│    │                       │ vulnerabilities?          │
├────┼───────────────────────┼───────────────────────────┤
│ 7  │ Platform Compatibility│ Compatible with Expo 58,  │
│    │                       │ RN 0.88+, Android 26-35?  │
├────┼───────────────────────┼───────────────────────────┤
│ 8  │ Runtime Overhead      │ Does it degrade startup   │
│    │                       │ time or baseline RAM?     │
├────┼───────────────────────┼───────────────────────────┤
│ 9  │ Long-Term Risk        │ Is it likely to become    │
│    │                       │ abandonware?              │
└────┴───────────────────────┴───────────────────────────┘
```

---

## 2. In-Depth Criteria Explained

### 1. Existing Capabilities
- Check `package.json` first. For example, if `crypto-js` or `expo-crypto` is already present, do not install another hashing library like `hash.js` or `md5`.
- If an existing Expo module provides the capability (e.g., `expo-file-system`, `expo-secure-store`), prefer it over unvetted third-party native libraries.

### 2. Offline Compatibility
- The library must not include telemetry, phone-home analytics, or mandatory remote cloud licensing checks.
- If the library attempts involuntary background network requests on startup, it is strictly rejected.

### 3. Licensing Restrictions
- **Allowed**: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC.
- **Prohibited without legal clearance**: AGPL, GPL (viral copyleft can compromise proprietary application code), Creative Commons Non-Commercial (CC-NC).

### 4. Binary & JavaScript Bundle Size
- Android APK and AAB sizes must remain lean.
- Do not introduce multi-megabyte JavaScript libraries for minor utilities (e.g., do not import full `lodash` when a single 5-line TypeScript helper suffices).

---

## 3. Dependency Vulnerability Auditing

- Run dependency audits regularly:
  ```bash
  npm audit
  ```
- Any dependency with Critical or High severity vulnerabilities must be patched immediately via `npm update` or `patch-package`.

---

## 4. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Consequence | Required Practice |
| :--- | :--- | :--- |
| **Installing a 500KB package for 1 function** | Bloats bundle size and startup time. | Implement the utility function cleanly in `src/utils/`. |
| **Using unmaintained libraries (no commits > 2 yrs)** | Incompatible with new React Native / Expo SDK releases. | Choose active, well-maintained libraries. |
| **Blindly running npm audit fix --force** | Installs breaking major versions that break builds. | Review and test each dependency update individually. |
| **Adding packages with viral copyleft licenses** | Legal compliance failure for commercial distribution. | Verify license is MIT, Apache-2.0, or BSD. |

---

## 5. Verification Checklist

- [ ] Has an existing dependency audit confirmed no duplicate package exists?
- [ ] Is the license permissive (MIT/Apache/BSD)?
- [ ] Does `npm audit` report 0 critical or high vulnerabilities?
- [ ] Has offline functionality been verified with the dependency installed?
