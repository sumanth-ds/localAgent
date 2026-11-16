# Security and Privacy Review Checklist

Use this checklist during **Phase 2 (Analyze)**, **Phase 4 (Implement)**, and **Phase 6 (Review)**:

## 1. Zero Involuntary Network Egress
- [ ] **Airplane Mode Operational**: Does the feature operate 100% without network connectivity?
- [ ] **No Hidden Telemetry**: Have unapproved analytics, crash reporters, or external telemetry pings been excluded?
- [ ] **BYOK Guardrails**: Are cloud network calls restricted exclusively to user-configured BYOK endpoints?

## 2. Secrets & Credential Protection
- [ ] **Zero Hardcoded Secrets**: Are there no API keys, tokens, signing certificates, or passcodes in source files?
- [ ] **Secret Scanner Passed**: Has `.gitleaks.toml` or secret detection passed with 0 findings?
- [ ] **Android Keystore Backing**: Are sensitive credentials and master encryption keys stored in `expo-secure-store`?

## 3. Input Validation & Prompt Injection Defense
- [ ] **Untrusted Input Boundaries**: Are user transcripts, calendar data, SMS messages, and document text wrapped in `<user_data>` delimiters?
- [ ] **Control Token Stripping**: Are special LLM tokens (`<|im_start|>`, `<|im_end|>`, `[INST]`) stripped before prompting?
- [ ] **Length Bounds**: Are user inputs and notes clamped to prevent context flooding attacks?

## 4. Tool Execution & Human Confirmation
- [ ] **Strict Zod Schemas**: Are all tool parameters strictly validated using Zod?
- [ ] **Physical Confirmation for High-Risk Actions**: Do Tier 3 (SMS, calls) and Tier 4 (deletion) tools require physical screen taps?
- [ ] **No Arbitrary Execution**: Is dynamic code execution (`eval()`, `new Function()`, raw shell invocation) strictly absent?

## 5. Android Component & Storage Security
- [ ] **Exported Component Lockdown**: Do all internal activities, services, and receivers declare `android:exported="false"`?
- [ ] **Private Internal Storage**: Are databases, models, and audio files stored strictly in private app storage (`context.getFilesDir()`)?
- [ ] **Encrypted Storage**: Is sensitive local storage encrypted via SQLCipher with 256-bit AES?
- [ ] **Log Sanitization**: Are logs verified to be free of PII, audio buffers, credentials, and full transcripts?

---

**Security Review Sign-Off**:
- **Reviewer**: AI Coding Agent / Security Engineer
- **Status**: [ ] Approved  [ ] Changes Required
- **Security Findings**:
