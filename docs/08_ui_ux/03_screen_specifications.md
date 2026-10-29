# Screen Specifications & Navigation Graph

**Document ID:** DOC-UI-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** UI Engineering & Mobile Layout Architect  
**Classification:** Screen Layout Specification  
**Framework:** Expo SDK 58 | Expo Router / React Navigation  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Mobile Layout Group | Screen catalog, navigation hierarchy, bottom tab architecture, and layout responsiveness. |

---

## 1. Navigation Architecture

```text
Root Navigation
├── OnboardingStack (First Launch Only)
└── MainBottomTabs
    ├── HomeScreen (Voice Orb Visualizer & Quick Actions)
    ├── ChatScreen (Conversation History & Streaming Messages)
    ├── MemoryScreen (Memory Vault & Entity Search)
    ├── ModelScreen (Model Catalog & Download Manager)
    └── SettingsScreen
        ├── PrivacyDashboardScreen
        ├── ToolManagementScreen
        └── HardwareDiagnosticScreen
```
