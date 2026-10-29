# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_doc(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Generated: {rel_path}")

# ==============================================================================
# SECTION 8: UI/UX
# ==============================================================================

# 8.1 UI/UX Design Documentation
write_doc("docs/08_ui_ux/01_ui_ux_design_documentation.md", """# UI/UX Design Documentation & Experience Philosophy

**Document ID:** DOC-UI-001  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Head of Design & Human-AI Interaction Group  
**Classification:** Product Design Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | UI/UX Design Group | Design philosophy, ergonomics, cognitive load optimization, and accessibility standards. |

---

## 1. Design Philosophy: The Calm Sovereign Assistant

The interface is built upon four foundational tenets of **Calm Technology**:
1. **Voice-First, Glance-Second:** Voice is the primary interaction medium; visual feedback is minimal, high-contrast, and glanceable.
2. **Deterministic Clarity:** The UI never obscures what the AI is doing. Agent thoughts, tool calls, and execution latencies are transparently inspectable.
3. **Zero Distraction / Dark Patterns:** No promotional banners, no social sharing prompts, no engagement gamification.
4. **Accessibility First (WCAG 2.1 AA):** All text elements maintain $\\\\ge 4.5:1$ contrast ratios; all touch targets meet the $\\\\ge 48\\\\times 48\\\\text{ dp}$ Android standard.
""")

# 8.2 Design System
write_doc("docs/08_ui_ux/02_design_system.md", """# Design System Specification

**Document ID:** DOC-UI-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Design Systems Lead & UI Engineer  
**Classification:** Design Tokens Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Design Systems Group | Color palettes, typographic hierarchy, elevation, spacing grid, and haptic tokens. |

---

## 1. Design Tokens & Color Palette

```typescript
export const DesignTokens = {
  colors: {
    // Backgrounds
    backgroundDark: '#0D0E12',       // Universal dark background
    surfaceDark: '#16181F',          // Cards and bottom sheets
    surfaceElevated: '#1E212B',      // Active modals and dialogs
    
    // Accents & Signals
    accentPrimary: '#6366F1',        // Indigo / Lavender primary action
    accentSecondary: '#10B981',      // Emerald Green: Privacy Active / Verified
    accentWarning: '#F59E0B',        // Amber: Confirmation Required
    accentDanger: '#EF4444',         // Rose Red: Deletion / Emergency Stop
    
    // Text Hierarchy
    textPrimary: '#FFFFFF',          // 100% white
    textSecondary: '#94A3B8',        // Slate 400
    textMuted: '#64748B',            // Slate 500
  },
  typography: {
    fontFamilySans: 'Inter, system-ui, -apple-system',
    fontFamilyMono: 'JetBrains Mono, monospace',
    fontSize: {
      xs: 12,
      sm: 14,
      base: 16,
      lg: 18,
      xl: 20,
      '2xl': 24,
      '3xl': 30,
    },
  },
  spacing: [0, 4, 8, 12, 16, 24, 32, 48, 64], // 4dp grid
};
```
""")

# 8.3 Screen Specifications
write_doc("docs/08_ui_ux/03_screen_specifications.md", """# Screen Specifications & Navigation Graph

**Document ID:** DOC-UI-003  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** UI Engineering & Mobile Layout Architect  
**Classification:** Screen Layout Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Mobile Layout Group | Screen catalog, navigation hierarchy, bottom tab architecture, and layout responsiveness. |

---

## 1. Navigation Architecture

```text
Root Navigation (React Navigation Native Stack)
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
""")

# 8.4 Voice UI Specification
write_doc("docs/08_ui_ux/04_voice_ui_specification.md", """# Voice UI Specification & Visual Voice Orb

**Document ID:** DOC-UI-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Motion Design & Voice Interaction Specialist  
**Classification:** Motion & Visual Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Motion Design Team | Voice Orb shader states, audio energy reactivity, haptic signatures, and barge-in transitions. |

---

## 1. The Interactive Voice Orb

The Voice Orb is rendered via Skia / OpenGL Shaders, responding in real-time to microphone amplitude:
- **`IDLE`:** Subtle, breathing lavender pulse ($0.5\\\\text{ Hz}$).
- **`LISTENING`:** Glowing cyan orb expanding and contracting proportionally to user speech RMS amplitude.
- **`THINKING`:** Rotating orbital rings indicating local LLM evaluation.
- **`SPEAKING`:** Fluid emerald wave ripples synchronizing with synthesized voice phonemes.
- **`ERROR`:** Amber vibration with immediate reset to Idle.
""")

# 8.5 Conversation UI
write_doc("docs/08_ui_ux/05_conversation_ui.md", """# Conversation UI Specification

**Document ID:** DOC-UI-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Frontend Chat Experience Engineer  
**Classification:** UI Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Chat Experience Group | Streaming markdown bubble, inline tool cards, thought disclosure toggles, and audio replay. |

---

## 1. Chat Bubble & Tool Card Specifications
- **Streaming Tokens:** Markdown tokens render progressively with a flashing vertical cursor bar.
- **Collapsible Thought Trace:** An expandable accordion shows the model's intermediate reasoning (`Thought: Checking alarms...`).
- **Inline Tool Execution Cards:** Shows status badges (`[Success: Alarm set for 07:00]`), parameters passed, and an "Undo" button where applicable.
""")

# 8.6 Memory UI
write_doc("docs/08_ui_ux/06_memory_ui.md", """# Memory Explorer UI Specification

**Document ID:** DOC-UI-006  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Information Architecture & UX Lead  
**Classification:** UI Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Information UX Group | Memory card grid, category filters, inline editing modal, and single-click fact deletion. |

---

## 1. Memory Vault Layout & Controls
- **Category Chips:** Horizontal scrolling filter bar (`All`, `Preferences`, `Personal`, `Tasks`, `Work`).
- **Memory Card:** Displays fact text, category pill, access count, and a trash icon for instant deletion.
- **Search Bar:** Real-time search executing hybrid FTS5 keyword matching as the user types.
""")

# 8.7 Model Manager UI
write_doc("docs/08_ui_ux/07_model_manager_ui.md", """# Model Manager UI Specification

**Document ID:** DOC-UI-007  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Platform UX & Systems Engineer  
**Classification:** UI Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Platform UX Group | Model catalog cards, storage progress bars, RAM requirement warnings, and download controls. |

---

## 1. Model Catalog Interface
- **Model Card:** Shows display name, parameter size (`0.5B`), file size (`390 MB`), RAM needed (`~600 MB`), and status (`Active`, `Installed`, `Available`).
- **RAM Compatibility Indicator:** Highlights in green if device RAM is sufficient, amber if tight, red if device is underpowered.
- **Action Buttons:** `[Download]`, `[Switch to this Model]`, `[Delete Weights]`.
""")

# 8.8 Agent Activity UI
write_doc("docs/08_ui_ux/08_agent_activity_ui.md", """# Agent Activity UI Specification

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
- Shows step-by-step badges: `1. Transcribing (320ms)` $\\\\rightarrow$ `2. Recalling Memory (35ms)` $\\\\rightarrow$ `3. Parsing Intent (210ms)` $\\\\rightarrow$ `4. Invoking AlarmTool (45ms)`.
- Displays real-time tokens-per-second counter and active hardware backend (CPU NEON vs GPU OpenCL).
""")

# 8.9 Permission & Confirmation UI
write_doc("docs/08_ui_ux/09_permission_and_confirmation_ui.md", """# Permission & Confirmation UI Specification

**Document ID:** DOC-UI-009  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Security UX Specialist  
**Classification:** UI Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Security UX Group | Tier 3 confirmation modal, countdown timer, biometric prompt integration, and cancellation controls. |

---

## 1. Confirmation Modal Specifications
- Intercepts Tier 3 actions (e.g. *"Delete Calendar Event"*).
- Visual Elements:
  - Amber warning shield icon.
  - Heading: *"Confirmation Required"*.
  - Parameter preview card with syntax highlighting.
  - Circular animated 10-second countdown ring.
  - Buttons: `[Cancel / Abort]` (Prominent gray) vs `[Confirm Execution]` (Red).
""")

# 8.10 Onboarding
write_doc("docs/08_ui_ux/10_onboarding.md", """# First-Time User Onboarding Flow

**Document ID:** DOC-UI-010  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Growth & UX Onboarding Lead  
**Classification:** Onboarding Specification  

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
""")

print("Section 8 generated successfully.")
