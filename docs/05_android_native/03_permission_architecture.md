# Android Permission Architecture

**Document ID:** DOC-NAT-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Security & Permissions Team  
**Classification:** Permission Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Security & Permissions Group | Runtime permission policies, graceful degradation matrix, and just-in-time explanation flows. |

---

## 1. Permission Matrix & Graceful Degradation

| Android Permission | Justification | Minimum API | Consequence if Denied by User |
| :--- | :--- | :--- | :--- |
| `RECORD_AUDIO` | Required for wake-word and voice transcription | API 21 | Voice loop disabled; app defaults to text-only chat UI. |
| `POST_NOTIFICATIONS` | Required for persistent foreground service | API 33 | Background wake-word disabled; voice works only in foreground. |
| `SCHEDULE_EXACT_ALARM`| Required to set precise alarms via voice | API 31 | Alarms default to inexact alarms or prompt system Clock app. |
| `READ_CALENDAR` / `WRITE_CALENDAR` | Required for calendar management tools | API 21 | Calendar tools disabled; AI informs user that permission is needed. |
| `READ_CONTACTS` | Required to look up contact phone numbers/names | API 21 | Contact lookup tool disabled. |
