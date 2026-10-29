# Monitoring & Privacy-Preserving Crash Reporting

**Document ID:** DOC-OPS-010  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Privacy & Observability Engineer  
**Classification:** Monitoring Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Observability Group | Zero-PII on-device crash logs, tombstone signal analysis, and manual diagnostic export. |

---

## 1. Zero-PII Crash Diagnostic Architecture
- Standard cloud analytics (Firebase/Sentry) are **strictly forbidden** to prevent user conversation leaks.
- Crashes generate a localized text file in `/data/user/0/com.localagent/files/crashes/`.
- **Sanitization:** All text strings, memory facts, and transcription tokens are stripped using regex before writing stack traces to disk.
- **User-Controlled Export:** The user can manually export sanitized stack traces to share with developers if desired.
