# UI/UX Consistency Review Checklist

Use this checklist during **Phase 3 (Plan)**, **Phase 4 (Implement)**, and **Phase 6 (Review)**:

## 1. Design System & Token Discipline
- [ ] **No Hardcoded Hex Colors**: Are all colors imported from `src/shared/theme/colors.ts`?
- [ ] **8-Point Spacing Grid**: Do all padding, margins, and gaps use tokens from `src/shared/theme/spacing.ts`?
- [ ] **Typography Scale**: Are all text elements styled using variants from `src/shared/theme/typography.ts`?
- [ ] **Border Radii**: Are corner radiuses standardized using `src/shared/theme/radius.ts`?
- [ ] **Reusable Component Usage**: Were buttons, cards, dialogs, badges, and inputs reused from `src/shared/ui/`?

## 2. Interaction & Voice UX
- [ ] **Clear Voice State Indicators**: Does the UI accurately convey IDLE, LISTENING, THINKING, SPEAKING, and INTERRUPTED states?
- [ ] **Streaming Token Updates**: Are tokens displayed incrementally as generated?
- [ ] **Tool Transparency**: Does `ToolExecutionCard` provide real-time visual progress during device automation?
- [ ] **High-Risk Confirmation**: Are destructive or external actions presented inside an `AgentActionCard` requiring touch?
- [ ] **Instant Barge-In Feedback**: Does the visualizer collapse immediately when the user speaks over the assistant?

## 3. Screen States & Error Recovery
- [ ] **Loading States**: Are skeleton loaders or spinners displayed during async operations?
- [ ] **Empty States**: Do lists and chat history have helpful empty state illustrations and actionable prompts?
- [ ] **Error States**: Are errors accompanied by clear, friendly explanations and a "Retry" button?
- [ ] **Simulation Mode Warning**: Is `SimulationModeBanner` displayed when running in Expo Go mock mode?

## 4. Accessibility (WCAG 2.1 AA)
- [ ] **Touch Target Size**: Are all interactive elements at least 48 x 48 dp?
- [ ] **Accessibility Labels**: Do all buttons and icons declare `accessibilityLabel` and `accessibilityRole`?
- [ ] **Contrast Compliance**: Do all text tokens satisfy minimum 4.5:1 contrast ratios?
- [ ] **Dynamic Font Scaling**: Does layout adapt gracefully without clipping when system font size is increased?

---

**UI/UX Review Sign-Off**:
- **Reviewer**: AI Coding Agent / Product Designer
- **Status**: [ ] Approved  [ ] Changes Required
- **Visual & Usability Notes**:
