# Privacy Dashboard Specification

**Document ID:** DOC-SEC-007  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Privacy UX & Compliance Group  
**Classification:** UI & Privacy Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Privacy UX Team | Privacy dashboard layout, real-time audit event streamer, and single-click wipe controls. |

---

## 1. Dashboard UI Components
1. **Network Egress Telemetry Meter:** Display Android's app-UID transmitted-byte counter when available, with an explicit "since device boot" scope. This counter is not per-request and does not identify a cloud destination; never display zero as a privacy certification.
2. **Microphone Access Timeline:** Logs every instance of voice capture with timestamp and duration.
3. **Tool Execution Ledger:** Live filterable list of all tools executed by the assistant.
4. **Memory Vault Inspector:** Allows viewing, searching, and deleting every semantic fact stored by the AI.
5. **Emergency Purge Button:** Red button with double confirmation: *"Erase All Memories & History Immediately"*.

## 2. Measurement Limitations

The Android bridge reads `TrafficStats.getUidTxBytes` for the application UID. The dashboard labels the value as cumulative transmitted bytes since device boot and reports "Not measured" when Android returns an unsupported value. It is not a per-request, per-host, or cloud-only measure and does not certify zero egress. Voice event duration and an independently filterable tool ledger are not currently measured by this counter.
