# Tool-Calling & Grammar-Constrained Decoding

**Document ID:** DOC-AI-008  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** AI Safety & Compilers Engineer  
**Classification:** Tool Execution Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | AI Safety Group | GBNF grammars, JSON schema enforcement, parameter sanitization, and dispatch interfaces. |

---

## 1. GBNF Grammar-Constrained Decoding

The C++ engine enforces a GBNF Grammar to mathematically prevent malformed JSON. All payloads are then validated with Zod before execution.

## 2. Bounded Local Workflows

The local agent workflow skill accepts up to eight structured skill steps with explicit IDs and dependencies. It validates the full dependency graph and supported actions before executing any step, rejects cycles and confirmation-required actions before side effects, and runs dependent steps only after their prerequisites succeed. Independent steps may continue after an unrelated step fails. This is a bounded local scheduler, not a general resource/capacity scheduler.
