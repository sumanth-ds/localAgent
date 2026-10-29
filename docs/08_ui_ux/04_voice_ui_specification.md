# Voice UI Specification & Visual Voice Orb

**Document ID:** DOC-UI-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Motion Design & Voice Interaction Specialist  
**Classification:** Motion & Visual Specification  
**Framework:** Expo SDK 58 | React Native Skia / Reanimated  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Motion Design Team | Voice Orb shader states, audio energy reactivity, haptic signatures, and barge-in transitions. |

---

## 1. The Interactive Voice Orb
- **`IDLE`:** Breathing lavender pulse ($0.5\text{ Hz}$).
- **`LISTENING`:** Glowing cyan orb expanding proportionally to speech RMS amplitude.
- **`THINKING`:** Rotating orbital rings indicating local LLM evaluation.
- **`SPEAKING`:** Fluid emerald wave ripples synchronizing with synthesized voice phonemes.
- **`ERROR`:** Amber vibration with immediate reset to Idle.
