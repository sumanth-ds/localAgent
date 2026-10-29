# Encryption & Cryptographic Key Management

**Document ID:** DOC-SEC-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Cryptographic Systems Specialist  
**Classification:** Cryptography Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Cryptography Group | Android KeyStore integration, SQLCipher AES-256-CBC, and secure memory erasure. |

---

## 1. Key Derivation & KeyStore Architecture

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   ANDROID HARDWARE KEYSTORE (TEE/STRONGBOX)            │
│  • Alias: "com.localagent.master_key"                                  │
│  • Key Type: AES-256-GCM (Hardware Master Key)                         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Key Wrapping
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                     ENCRYPTED SHARED PREFERENCES                       │
│  • Holds Wrapped Database Passphrase                                   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Unwraps at Application Cold Boot
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   SQLCIPHER DATABASE ENCRYPTION (AES-256)              │
│  • PRAGMA key = 'unwrapped_passphrase';                                │
│  • 4,096-byte Page Encryption with HMAC-SHA512                         │
└────────────────────────────────────────────────────────────────────────┘
```
