import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type HapticFeedbackLevel = 'light' | 'medium' | 'selection';

/**
 * Triggers subtle, non-blocking tactile feedback for premium UI interactions.
 * Safely no-ops on web or devices/runtimes without haptic hardware.
 */
export function triggerHaptic(level: HapticFeedbackLevel = 'light'): void {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    if (level === 'selection') {
      void Haptics.selectionAsync().catch(() => {});
      return;
    }

    const style =
      level === 'medium'
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light;

    void Haptics.impactAsync(style).catch(() => {});
  } catch {
    // Ignore haptic failures on unsupported devices or test runtimes
  }
}
