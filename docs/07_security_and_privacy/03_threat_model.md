# STRIDE Threat Model

**Document ID:** DOC-SEC-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Threat Modeling & AppSec Team  
**Classification:** Security Assessment Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | AppSec Group | STRIDE threat evaluation across Voice, Inference, Storage, and Tool execution. |

---

## 1. STRIDE Threat Assessment Matrix

| Threat Category | Threat Vector | Risk Level | Mitigation Architecture |
| :--- | :--- | :--- | :--- |
| **Spoofing** | Adversary imitates wake word to trigger background actions | Medium | Sensitive actions (Tier 3) require physical device unlock and interactive confirmation modal. |
| **Tampering** | Malicious app modifies local GGUF model file on disk | High | SHA-256 integrity hash verified on model load; stored in protected internal sandboxed directory. |
| **Repudiation** | User denies commanding an action that altered device state | Low | Immutable local `privacy_audit_logs` table records exact timestamp, tool name, and parameters. |
| **Information Disclosure** | Physical thief extracts private memories from SQLite database | High | Full database encryption via SQLCipher with keys protected by hardware-backed Android KeyStore. |
| **Denial of Service** | Complex prompt forces infinite LLM generation loop causing thermal crash | High | Hard generation ceiling ($N=512$ tokens), ReAct loop cap ($N=3$), and 6-second timeout watchdog. |
| **Elevation of Privilege** | Indirect prompt injection attempts to invoke unapproved Android APIs | Critical | LLM cannot call native APIs directly; strict JSON schema validation and 3-Tier Security Gatekeeper. |
