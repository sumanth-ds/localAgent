# Battery & Thermal Testing Specification

**Document ID:** DOC-OPS-008  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Hardware Power Profiling Specialist  
**Classification:** Power & Thermal Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Power Lab Group | Monsoon power measurement, 24-hour battery endurance tests, and thermal camera profiling. |

---

## 1. Test Protocols & Standards
- **24-Hour Idle Drain Test:** Device with wake-word active in dark room; current draw must remain below 50mA average ($< 1.3\%$ battery drain per hour).
- **Thermal Stress Test:** 30 consecutive turns of LLM reasoning; device skin temperature must not exceed $42^\circ\text{C}$ in ambient $22^\circ\text{C}$ room.
