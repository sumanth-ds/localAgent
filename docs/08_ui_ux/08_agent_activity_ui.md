# Agent Activity UI Specification

**Document ID:** DOC-UI-008  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Agent UX & Telemetry Engineer  
**Classification:** UI Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Agent UX Group | Real-time agent activity drawer, execution latency breakdown, and schema inspector. |

---

## 1. Activity Drawer Components
- Slides up from the bottom during complex multi-step reasoning.
- Shows step-by-step badges: `1. Transcribing (320ms)` $\rightarrow$ `2. Recalling Memory (35ms)` $\rightarrow$ `3. Parsing Intent (210ms)` $\rightarrow$ `4. Invoking Tool (45ms)`.
- Displays real-time tokens-per-second counter and active hardware backend.
