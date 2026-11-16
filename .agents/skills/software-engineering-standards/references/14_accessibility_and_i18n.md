# Accessibility and Internationalization Standards

## 1. Accessibility (a11y) Standards

Every user must be able to use the assistant effectively, regardless of visual, motor, or auditory abilities. The application must adhere to WCAG 2.1 Level AA standards.

### A. Screen Reader Support (Android TalkBack)
1. **Interactive Elements**:
   - Every clickable or tappable component must declare:
     - `accessibilityRole`: `'button'`, `'link'`, `'switch'`, `'header'`, etc.
     - `accessibilityLabel`: Clear, succinct description of action (e.g., `"Mute microphone"`, `"Start new conversation"`).
     - `accessibilityState`: Current state (e.g., `{ disabled: true, selected: false }`).
2. **Decorative Elements**:
   - Decorative background gradients, ornamental icons, or ambient visualizers must declare `accessible={false}` or `importantForAccessibility="no"` so TalkBack ignores them.

### B. Touch Target Dimensions
- **Minimum Target Size**: All interactive buttons, icon buttons, and list items must have a touch target of at least **48 x 48 dp**.
- Use React Native's `hitSlop` property on smaller icons to expand the hit zone:
  ```typescript
  <TouchableOpacity
    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
    accessibilityRole="button"
    accessibilityLabel="Close drawer"
    onPress={onClose}
  >
    <AppIcon name="X" size={24} />
  </TouchableOpacity>
  ```

### C. Visual Contrast & Dynamic Font Scaling
1. **Contrast Ratios**:
   - Normal text (under 18pt): Minimum contrast ratio of **4.5:1** against the background.
   - Large text (18pt+ or bold 14pt+): Minimum contrast ratio of **3:1**.
2. **Dynamic Font Scaling**:
   - Test UI with Android System Font Size set to Largest (e.g., 1.3x - 1.5x scale).
   - Ensure text containers do not use fixed pixel heights (`height: 40`) with `overflow: 'hidden'`. Use `minHeight` and allow layout wrapping.

---

## 2. Internationalization (i18n) & Localization (l10n)

### A. String Externalization
- Never hardcode user-facing strings directly into JSX:
  - ❌ `<Text>Settings</Text>`
  - ✅ `<Text>{t('settings.title')}</Text>`
- Keep all localizable strings organized in structured JSON resource files with semantic keys.

### B. Numbers, Dates, and Currencies
- Never manually format dates, timestamps, or numbers using string concatenation.
- Use standard `Intl.DateTimeFormat` and `Intl.NumberFormat` respecting the device's current locale.

### C. Multi-Language Voice Support & Accent Adaptation
- Voice interaction features must support multiple language models via `SherpaSpeechEngine` and `AccentAdaptationEngine.ts`.
- When switching languages, verify that both the Speech-To-Text (STT) model and the Text-To-Speech (TTS) voice are swapped synchronously.

---

## 3. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Consequence | Required Practice |
| :--- | :--- | :--- |
| **Missing accessibilityLabel on Icon Buttons**| TalkBack reads "unlabelled button"; visually impaired users cannot navigate. | Always add descriptive `accessibilityLabel`. |
| **Fixed container heights on text** | Text gets clipped or truncated when user increases system font size. | Use `minHeight` or flex layouts without fixed heights. |
| **Hardcoding date formats like MM/DD/YYYY** | Confuses users in regions using DD/MM/YYYY. | Use `Intl.DateTimeFormat(locale)`. |
| **Arbitrary low-contrast text colors** | Unreadable in bright sunlight or for users with low vision. | Validate against WCAG 4.5:1 contrast ratio. |

---

## 4. Verification Checklist

- [ ] Do all interactive elements provide `accessibilityRole` and `accessibilityLabel`?
- [ ] Are touch targets at least 48 x 48 dp?
- [ ] Does text render without clipping when system font size is increased to 1.3x?
- [ ] Do text color tokens meet the WCAG 4.5:1 contrast requirement?
- [ ] Are dates and numbers formatted using `Intl` locale-aware APIs?
