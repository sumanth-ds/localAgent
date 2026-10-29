# First-Time User Onboarding Flow

**Document ID:** DOC-UI-010  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Growth & UX Onboarding Lead  
**Classification:** Onboarding Specification  
**Framework:** Expo SDK 58 (`expo@58.0.5`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Growth UX Group | 5-step onboarding wizard: Privacy Pledge, Mic Permission, Model Asset Setup, Wake Calibration, Quick Tour. |

---

## 1. Step-by-Step Onboarding Architecture

```text
Step 1: Privacy Pledge
"Your thoughts never leave your phone. 100% offline. Zero telemetry."
    ↓
Step 2: Microphone Permission Request
Contextual explanation of why on-device audio capture is needed.
    ↓
Step 3: Initial Model Unpacking & Setup
Unpacks bundled 0.5B weights (~390MB) or downloads via Wi-Fi with progress bar.
    ↓
Step 4: Wake-Word Calibration
User speaks "Hey Agent" 3 times to tune sensitivity threshold to their voice.
    ↓
Step 5: Completion & Voice Welcome
Assistant speaks first greeting locally: "Welcome. I am ready to assist you offline."
```
