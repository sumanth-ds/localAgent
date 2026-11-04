# Enterprise Security Architecture & Continuous Monitoring Specification

**Document ID:** DOC-SEC-008  
**Version:** 2.0.0  
**Status:** Approved / Engineering Baseline  
**Classification:** Enterprise Security Specification  
**Frameworks:** OWASP MASVS v2.0, OWASP MASTG, OWASP ASVS v4.0.3, Android Platform Security Standards  

---

## 1. Security Architecture Overview & Trust Boundaries

The application is architected under an on-device **Zero-Trust Local Execution Model**:
1. **AI Inference Runtime is Untrusted (Ring 3):** The quantized on-device LLM (`llama.rn`, `sherpa-onnx`) is treated as an unpredictable probabilistic engine capable of hallucination and indirect prompt injection. It has zero Android OS permissions and cannot invoke native services directly.
2. **TypeScript Agent Orchestrator (Ring 2):** Provides schema enforcement (Zod), ReAct loop bounds ($N \le 3$), token limits ($N \le 512$), and prompt sanitization.
3. **Deterministic Native Policy Engine (Ring 1):** Every action request emitted by the TypeScript agent is gated at both the TypeScript and native Kotlin module boundaries (`ActionPolicyEngine`, `AndroidActionExecutor`, `ExpoAgentToolsModule`).
4. **Hardware-Backed Cryptographic Root (Ring 0):** Android KeyStore (TEE / StrongBox) AES-256-GCM master key with biometric authentication gating and hardware enrollment invalidation (`setInvalidatedByBiometricEnrollment(true)`).

```mermaid
flowchart TD
    subgraph Ring0 ["Ring 0: Hardware Root of Trust"]
        KS["Android KeyStore (TEE / StrongBox)"]
        BIO["BiometricPrompt (Strong Authenticator)"]
    end

    subgraph Ring1 ["Ring 1: Kotlin Native OS Layer"]
        APE["ActionPolicyEngine (Deterministic)"]
        SCM["SecurityCheckManager (Anti-Tamper & Root)"]
        EXEC["AndroidActionExecutor & Gatekeeper"]
        VFS["VoiceForegroundService (Isolated Mic)"]
    end

    subgraph Ring2 ["Ring 2: TypeScript Application Layer"]
        STM["SecurityTelemetryManager (Zero-PII)"]
        LCR["LocalConversationRepository (AES-256-GCM)"]
        DPE["DeterministicPolicyEngine"]
        VAO["VoiceAgentOrchestrator"]
    end

    subgraph Ring3 ["Ring 3: Untrusted Inference Kernel"]
        LLM["Llama.rn / GGUF Weights (mmap)"]
        ONNX["Sherpa-ONNX Local STT / KWS"]
    end

    LLM -->|"JSON Proposed Tool Call"| VAO
    VAO -->|"Evaluate Risk Tier"| DPE
    DPE -->|"Enforce Gatekeeper & Biometric"| EXEC
    EXEC -->|"Validate Auth State"| APE
    EXEC -->|"Sign / Decrypt Data"| KS
    BIO -->|"Biometric Challenge"| KS
    SCM -->|"Integrity Signals"| STM
```

---

## 2. Application Attack Surface Inventory

| Attack Surface Component | Exposure Vector | Inherent Risk | Implemented Control | Residual Risk |
| :--- | :--- | :--- | :--- | :--- |
| **Android Manifest & IPC** | Exported activities, services, deep links (`local-private-ai-agent://`) | HIGH | Strict intent filtering; unexported foreground service; system permission gating on VoiceInteraction & Accessibility services. | LOW |
| **App Storage & Backups** | `adb backup`, cloud backups, device migration | HIGH | `android:allowBackup="false"`, `dataExtractionRules.xml`, and `backup_rules.xml` excluding all directories. | NONE |
| **Hardware Backend Downloads** | Remote `.tar.gz` downloads for GPU/NPU acceleration | CRITICAL | Strict HTTPS domain allowlist (`github.com`, `huggingface.co`), path traversal sanitization, fail-closed error handling. | LOW |
| **AI Model File Loading** | GGUF weight files from internal/external storage | HIGH | SHA-256 integrity hash verification against hardcoded catalog digest; GGUF magic header check. | LOW |
| **Direct Bridge Calls** | Malicious JS/injection calling native `executeTool` | HIGH | Native `ActionPolicyEngine` gatekeeper enforces biometric app lock and voice confirmation in Kotlin. | LOW |
| **Screen Scraping / Recents** | Task switcher thumbnail capture, overlays | MEDIUM | `FLAG_SECURE` app switcher protection via `BiometricSecurityManager.setAppSwitcherProtection`. | LOW |
| **Network Egress** | Telemetry, cloud model leakage | HIGH | Offline-first default; Zero cleartext traffic via `network_security_config.xml`; real-time egress byte counter. | LOW |

---

## 3. Sensitive Data Inventory & Storage Classification

| Data Category | Classification | Storage Location | Encryption Mechanism | Retention Policy |
| :--- | :--- | :--- | :--- | :--- |
| **Master Cryptographic Keys** | TOP SECRET | Android KeyStore (TEE/StrongBox) | Hardware-backed AES-256-GCM | Persistent until biometric enrollment change or user reset |
| **Conversation History** | RESTRICTED | Sandboxed document directory (`local-conversations-v1.json`) | AES-256-GCM via Android KeyStore key | User-cleared or 90 days manual retention |
| **Declarative Memories** | RESTRICTED | Sandboxed vault | AES-256-CBC + HMAC-SHA256 authenticated encryption | Persistent until explicit user deletion |
| **Raw Voice Audio** | RESTRICTED | Volatile RAM buffer only | Transient in-memory circular buffer | **0 Days (Zero disk persistence)** |
| **Security Audit Logs** | INTERNAL CONFIDENTIAL | Sandboxed memory/audit store | In-memory circular buffer (500 events) | 14 days auto-expiration with Zero-PII sanitization |
| **App Preferences** | INTERNAL | `expo-secure-store` / SharedPreferences | Keystore-wrapped preferences | Preserved across app restarts |

---

## 4. Threat-Response Matrix

| Security Condition | Detection Mechanism | Immediate Response | Recovery Mechanism |
| :--- | :--- | :--- | :--- |
| **Modified / Repackaged APK** | Package certificate digest mismatch & `SecurityCheckManager` | Log ELEVATED tamper alert; restrict privileged automation tools | Prompt user to download official signed APK |
| **Rooted / Tampered OS** | SU binary discovery & test-keys build tags | Elevate security risk tier; disable silent auto-execution | Graceful downgrade to manual-confirmation mode |
| **Debugger Attached in Production** | `Debug.isDebuggerConnected()` | Log security event; block sensitive Keystore decryption | Detach debugger and restart release build |
| **Biometric Enrollment Changed** | `KeyPermanentlyInvalidatedException` | Invalidate encrypted vault cache; require re-authentication | Re-enroll biometrics and reset master key |
| **Destructive Tool Attempt** | `DeterministicPolicyEngine` (DESTRUCTIVE tier) | Block execution; require biometric prompt authentication | Biometric authentication success |
| **High-Risk Action Attempt** | `DeterministicPolicyEngine` (HIGH tier) | Pause execution; require explicit user voice/UI confirmation | User affirmative reply ("Proceed", "Yes") |
| **Network Cleartext Downgrade** | `network_security_config.xml` | Block connection at OS network socket layer | TLS 1.3 / 1.2 retry with trusted system CA |
| **Corrupted Model File** | `ModelFileValidator` SHA-256 check | Abort model loading; reject file from inference runtime | Re-download verified model from catalog |

---

## 5. Security Release Checklist & Verification Gates

- [x] `android:allowBackup="false"` verified in `AndroidManifest.xml`.
- [x] `dataExtractionRules.xml` and `backup_rules.xml` deployed and verified.
- [x] `network_security_config.xml` blocks cleartext traffic across all domains.
- [x] Release minification and R8 code shrinking enabled in `gradle.properties`.
- [x] Resource shrinking enabled in `gradle.properties`.
- [x] Verbose and debug logging (`Log.v`, `Log.d`, `Log.i`) stripped in release ProGuard rules.
- [x] Dev Client Network Inspector disabled in release configuration.
- [x] Keystore passwords excluded from version control (`.gitignore` + `keystore.properties.example`).
- [x] Native tools (`send_sms_direct`, `direct_call_with_speaker`, `reply_notification`) gated by Kotlin policy engine.
- [x] Native runtime integrity module (`SecurityCheckManager`) implemented.
- [x] Enterprise security telemetry (`SecurityTelemetryManager`) implemented with zero PII.
- [x] Backend download URLs validated against HTTPS allowlist and path traversal sanitized.
- [x] 100% test pass rate across unit, integration, and security test suites (178 passing tests).
