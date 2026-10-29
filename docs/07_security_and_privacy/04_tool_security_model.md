# Tool Security Model & 3-Tier Policy Engine

**Document ID:** DOC-SEC-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Safety & Policy Systems Lead  
**Classification:** Security Policy Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Policy Systems Group | 3-Tier security taxonomy, confirmation modal protocols, and automatic rollback handlers. |

---

## 1. The 3-Tier Tool Security Taxonomy

```text
┌────────────────────────────────────────────────────────────────────────┐
│                       3-TIER TOOL SECURITY TAXONOMY                    │
├─────────────────┬──────────────────┬───────────────────────────────────┤
│ TIER 1: SAFE    │ TIER 2: REVERSIBLE│ TIER 3: CRITICAL / IRREVERSIBLE   │
│ (Read-Only)     │ (State-Changing) │ (High Risk / Permanent Impact)    │
├─────────────────┼──────────────────┼───────────────────────────────────┤
│ • Read battery  │ • Set alarm      │ • Delete calendar event           │
│ • Get Wi-Fi info│ • Create note    │ • Clear all memories              │
│ • Read calendar │ • Toggle torch   │ • Format local storage            │
│ • Read time     │ • Adjust volume  │ • Send SMS / Place Phone Call     │
├─────────────────┼──────────────────┼───────────────────────────────────┤
│ Execution: Auto │ Execution: Auto  │ Execution: BLOCKED until user taps│
│ (Zero friction) │ + Undo Snackbar  │ interactive confirmation modal    │
└─────────────────┴──────────────────┴───────────────────────────────────┘
```
