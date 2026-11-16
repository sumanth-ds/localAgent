# Professional UI/UX and Design System Standards

## 1. Design System Philosophy: One Cohesive Product

The user interface must feel like a single, exquisitely crafted, professional product—never a collection of disconnected screens built by different developers.

Every visual element must be constructed using the tokens defined in `src/shared/theme/`:
- **Colors**: `src/shared/theme/colors.ts`
- **Spacing**: `src/shared/theme/spacing.ts`
- **Border Radius**: `src/shared/theme/radius.ts`
- **Typography**: `src/shared/theme/typography.ts`

---

## 2. Design Token Governance & Rules

### A. Colors & Dark Mode
- **Zero Arbitrary Hex Values**: Never write raw color hex codes (e.g., `#1E1E2E`, `#6366F1`) inside screen or component stylesheets. Always use semantic color tokens:
  - `colors.background.primary`, `colors.background.secondary`, `colors.background.card`
  - `colors.text.primary`, `colors.text.secondary`, `colors.text.muted`
  - `colors.accent.primary`, `colors.accent.hover`
  - `colors.status.success`, `colors.status.warning`, `colors.status.error`
- **Contrast Ratios**: All text against its background must meet WCAG 2.1 AA standards (minimum 4.5:1 for body text, 3:1 for large text).

### B. Spacing Scale (8-Point Grid)
All padding, margin, gap, and dimension spacing must use the standard 8-point spacing grid from `spacing.ts`:
- `spacing.xs` = 4px
- `spacing.sm` = 8px
- `spacing.md` = 16px
- `spacing.lg` = 24px
- `spacing.xl` = 32px
- `spacing.xxl` = 48px
Arbitrary margins like `margin: 13px` or `padding: 27px` are strictly prohibited.

### C. Typography Hierarchy
Use only standardized typography variants from `typography.ts`:
- `typography.heading.h1` (32px / Bold)
- `typography.heading.h2` (24px / SemiBold)
- `typography.heading.h3` (20px / SemiBold)
- `typography.body.large` (16px / Regular)
- `typography.body.medium` (14px / Regular)
- `typography.body.small` (12px / Regular)
- `typography.caption` (11px / Medium)

---

## 3. Reusable UI Component Library (`src/shared/ui/`)

Before building any UI element, check and reuse existing components from `src/shared/ui/`:

| Component Category | Location | Usage |
| :--- | :--- | :--- |
| **Buttons** | `src/shared/ui/Button/` | Primary, Secondary, Ghost, Danger, Icon-only buttons with built-in press feedback and disabled states. |
| **Cards** | `src/shared/ui/Card/` | Surface containers for stats, action cards, device toggles. |
| **Dialogs & Modals**| `src/shared/ui/Dialog/` | Confirmation modals, alert dialogs, custom option selectors. |
| **Feedback** | `src/shared/ui/Feedback/`| Loading spinners, progress bars, empty state views, error banners. |
| **Icons** | `src/shared/ui/Icon/` | Standardized wrappers around `lucide-react-native` icons. |
| **Inputs** | `src/shared/ui/Input/` | Text inputs, search bars, toggle switches with error validation styles. |
| **Layouts** | `src/shared/ui/Layout/` | Screen wrappers, safe area containers, header bars. |

---

## 4. AI-Specific Interaction States & Voice UX

Voice assistants require distinctive, highly responsive visual feedback to communicate system state:

```text
┌────────────────────────────────────────────────────────┐
│ Voice State Visual Language                            │
├──────────────┬─────────────────────────────────────────┤
│ IDLE         │ Subtly pulsing VoiceOrb / KVoiceOrb     │
├──────────────┼─────────────────────────────────────────┤
│ LISTENING    │ Audio amplitude reactive ribbon / orb   │
│              │ expands with microphone decibels        │
├──────────────┼─────────────────────────────────────────┤
│ THINKING /   │ Shimmering breathing glow               │
│ PROCESSING   │ "Processing..." indicator               │
├──────────────┼─────────────────────────────────────────┤
│ SPEAKING     │ SiriAudioWaveRibbon / VoiceVisualizer   │
│              │ synchronized with audio output stream   │
├──────────────┼─────────────────────────────────────────┤
│ INTERRUPTED  │ Instantaneous wave collapse to idle     │
│ (BARGE-IN)   │ Zero lag visual transition              │
├──────────────┼─────────────────────────────────────────┤
│ TOOL ACTION  │ ToolExecutionCard with progress spinner │
│              │ or AgentActionCard requiring touch tap  │
└──────────────┴─────────────────────────────────────────┘
```

### AI UX Guidelines:
1. **Streaming Token Display**: Render tokens progressively in chat messages as they arrive. Do not pop the complete message onto screen after generation ends.
2. **Action Transparency**: When the agent invokes an on-device tool, display a `ToolExecutionCard` showing the tool name, status, and result.
3. **Sensitive Confirmation**: Display high-risk actions (SMS, deleting events) inside an `AgentActionCard` with explicit "Confirm" and "Cancel" buttons. Never auto-execute destructive operations.
4. **Offline & Simulation Indicators**:
   - When running in Airplane Mode or fully offline, show the `PrivacyBadge` indicating local execution.
   - When running in Expo Go mock mode, display the `SimulationModeBanner` so the user knows native inference is mocked.

---

## 5. Accessibility & Touch Targets

1. **Touch Targets**: All interactive elements (buttons, icons, list items) must have a minimum clickable area of **48 x 48 dp**.
2. **Screen Readers**: Every interactive component must provide meaningful `accessibilityLabel`, `accessibilityRole`, and `accessibilityHint` props for Android TalkBack.
3. **Dynamic Font Scaling**: Layouts must not clip text when system font size is increased. Avoid fixed container heights with `overflow: 'hidden'` on text blocks.

---

## 6. Pre-Implementation Checklist for New Screens

Before writing any new screen or component:
1. [ ] Inspect existing screens (e.g., `SettingsScreen.tsx`, `MemoryScreen.tsx`, `ChatScreen.tsx`) to understand layout, padding, and navigation conventions.
2. [ ] Identify which components from `src/shared/ui/` can be reused directly.
3. [ ] Verify that all colors, fonts, and spacings are imported from `src/shared/theme`.
4. [ ] Ensure empty states, loading states, and error states are accounted for.
5. [ ] Verify touch targets and accessibility labels on all interactive views.

---

## 7. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Why it is Forbidden | Required Alternative |
| :--- | :--- | :--- |
| **Hardcoding `#FFFFFF` or `#000000`** | Breaks theming and produces inconsistent contrast. | Use `colors.text.primary` or `colors.background.primary`. |
| **Custom inline buttons** | Inconsistent padding, border radius, and active states. | Use `<Button variant="primary">` from `src/shared/ui/`. |
| **Tiny touch targets (< 36dp)** | Frustrates users and fails mobile accessibility audits. | Wrap in `TouchableOpacity` with `hitSlop` or min 48dp size. |
| **Silent voice processing** | User thinks the app froze during a 2s inference pass. | Show thinking spinner / visualizer immediately upon silence detection. |
| **Blocking UI during tool execution** | Freezes touch interactions. | Run tool asynchronously and show inline loading card. |
