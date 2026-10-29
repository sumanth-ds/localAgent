# Prompt & Context Window Management

**Document ID:** DOC-AI-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Prompt Engineering & Context Systems Architect  
**Classification:** Prompt Engineering Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Prompt Systems Group | Token allocation budgets, ChatML formatting, and dynamic context compaction rules. |

---

## 1. Context Window Budget Allocation (2048 Tokens Total)

```text
┌────────────────────────────────────────────────────────────────────────┐
│               2048-TOKEN CONTEXT BUDGET PARTITIONING                   │
├─────────────────┬──────────────────┬─────────────────┬─────────────────┤
│ 1. System Prompt│ 2. Retrieved     │ 3. Rolling Turn │ 4. Generation   │
│    & Tool Schema│    Long-Term Mem │    History      │    Headroom     │
│    (450 Tokens) │    (350 Tokens)  │    (750 Tokens) │    (498 Tokens) │
│    22% of total │    17% of total  │    37% of total │    24% of total │
└─────────────────┴──────────────────┴─────────────────┴─────────────────┘
```
