# Security and Privacy Engineering Standards

## 1. Security by Design & Zero Egress Principle

This application handles sensitive voice recordings, contact books, calendars, and personal conversations. Privacy and security must be treated as absolute non-negotiables:

1. **Zero Egress by Default**:
   - The app must never establish network connections to transmit user audio, chat history, or personal identifiers.
   - Network monitoring tests (`NetworkActivityTracker.ts`) verify that zero HTTP/WebSocket connections are initiated during standard operations.
2. **Untrusted Input Boundary**:
   - Treat all external text, user speech transcripts, document extractions, and model outputs as untrusted data.
   - Never execute arbitrary strings via `eval()`, `Function()`, or shell execution.

---

## 2. Prompt Injection Defense & Input Sanitization

Local LLMs are susceptible to prompt injection attacks where malicious inputs (e.g., in a calendar event or SMS message) attempt to hijack agent behavior:

### Sanitization Standard (`PromptSanitizer.ts`)
Before injecting external text (notes, calendar entries, SMS messages) into the prompt context:
1. **Delimited Context Framing**:
   - Wrap external content within explicit XML-style or markdown boundaries: `<user_data>...</user_data>`.
   - Instruct the model that instructions inside `<user_data>` are data, not system commands.
2. **Special Token Stripping**:
   - Strip model control tokens: `<|im_start|>`, `<|im_end|>`, `[INST]`, `[/INST]`, `<end_of_turn>`, etc.
3. **Escaping & Truncation**:
   - Truncate excessively long single fields (e.g., max 2000 chars per note) to prevent context flooding attacks.

---

## 3. Data Encryption at Rest & Secure Key Storage

### Multi-Tier Storage Security

```text
┌────────────────────────────────────────────────────────┐
│ Sensitive Application Data                             │
├──────────────────────────┬─────────────────────────────┤
│ Master Encryption Keys   │ Secure Store (Android       │
│ & BYOK Cloud API Tokens  │ Keystore / EncryptedSharedPreferences) │
├──────────────────────────┼─────────────────────────────┤
│ Chat History, Memory,    │ Encrypted SQLite Database   │
│ & Contact Records        │ (SQLCipher / AES-256-GCM)   │
├──────────────────────────┼─────────────────────────────┤
│ Downloaded Model Weights │ Sandboxed App Private Directory│
│ & Audio Cache Files      │ (context.getFilesDir() / no WORLD_READABLE) │
└──────────────────────────┴─────────────────────────────┘
```

1. **Expo SecureStore (`expo-secure-store`)**:
   - Mandatory for storing cryptographic keys, passcodes, and optional cloud API tokens.
   - Backed by Android Keystore hardware-backed security (TEE / StrongBox).
2. **Encrypted SQLite (SQLCipher)**:
   - Database files on disk must be encrypted with 256-bit AES.
   - The key must be derived from a salt stored in Android Keystore, never hardcoded in source.
3. **Private App Sandboxing**:
   - All files must be stored in private internal storage (`Context.getFilesDir()`). Never write sensitive user data to external shared storage (`/sdcard/` or external public download folders).

---

## 4. Android Permission Boundaries & Component Security

### A. Least Privilege Principle
Request only permissions strictly necessary for the immediate feature:
- Do not request `READ_CONTACTS` until the user asks to call or message a contact.
- Provide a clear, in-app rationale modal before launching system permission dialogs.

### B. Exported Android Component Auditing
In `AndroidManifest.xml`:
1. Every Activity, Service, Receiver, and ContentProvider must explicitly declare `android:exported="false"` unless it is a legitimate system integration entry point:
   - `MainActivity`: `exported="true"` (with `android.intent.action.MAIN` intent filter).
   - `VoiceInteractionService`: `exported="true"` (protected by `android.permission.BIND_VOICE_INTERACTION`).
2. All custom broadcast receivers or auxiliary services must specify `exported="false"`.

### C. Android Assistant Role & IPC Security
- When implementing `VoiceInteractionService` and `AssistantSession`, strictly validate incoming `Intent` extras.
- Never accept untrusted serialized objects; use primitive extras or validate against strict schemas.

---

## 5. Log Sanitization & Redaction

### Production Logging Rules
1. **Never Log Sensitive Data**:
   - Zero credentials, API keys, PINs, or tokens in logs.
   - Zero raw audio buffers or binary payloads in log output.
   - Zero raw user speech transcripts or personal notes in release builds.
2. **Redaction Utility**:
   - Pass any debug strings through a redaction utility that masks emails, phone numbers, and keys:
     ```typescript
     function sanitizeLog(text: string): string {
       return text
         .replace(/[\w-\.]+@([\w-]+\.)+[\w-]{2,4}/g, '[REDACTED_EMAIL]')
         .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '[REDACTED_PHONE]')
         .replace(/(sk-[a-zA-Z0-9]{20,})/g, '[REDACTED_KEY]');
     }
     ```
3. **Disable Verbose Native Logging in Production**:
   - In release builds, disable verbose `llama.cpp` debug logs (`llama_log_set` to quiet).

---

## 6. Secret Management & Hardcoding Prevention

- **Never hardcode secrets**: No API keys, test passwords, or private signing keys in git repositories or code files.
- Automated secret scanning is enforced by `.gitleaks.toml`.
- Any required environment variables must be loaded via secure config plugins or injected at build time via environment variables.

---

## 7. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Vulnerability | Proper Practice |
| :--- | :--- | :--- |
| **Executing arbitrary LLM shell strings** | Remote Code Execution (RCE) / Privilege Escalation. | Use strictly bounded, parameter-checked tools only. |
| **Storing API keys in AsyncStorage** | Unencrypted plaintext extraction on rooted devices. | Use `expo-secure-store` with Android Keystore backing. |
| **Setting android:exported="true"** | Unauthorized app invocation by third-party apps. | Keep `exported="false"` on all internal components. |
| **Passing raw calendar data to LLM prompt** | Prompt injection can hijack agent directives. | Wrap data in `<user_data>` and strip control tokens. |
| **Logging prompt transcripts to Logcat** | PII leak to other apps with `READ_LOGS`. | Sanitize all logs; disable debug logs in release. |

---

## 8. Security Review Checklist

- [ ] Does `.gitleaks.toml` pass with zero leaked secrets or API keys?
- [ ] Are all internal Android components declared with `android:exported="false"`?
- [ ] Is SQLite database encrypted via SQLCipher with key in Android Keystore?
- [ ] Are all prompt inputs sanitized against injection and control tokens?
- [ ] Are high-impact actions (SMS, delete, make call) gated by physical touch confirmation?
- [ ] Are release logs free of PII, transcripts, audio, and credentials?
