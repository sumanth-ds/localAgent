/**
 * @file useTheme.ts
 * Reactive hook to resolve the active AppTheme from the application settings store.
 */

import { useSettingsStore } from '../../state/useSettingsStore';
import { getTheme, type AppTheme } from './colors';

export function useTheme(): AppTheme {
  const themeId = useSettingsStore((s) => s.themeId);
  const isDarkMode = useSettingsStore((s) => s.isDarkMode);
  return getTheme(themeId || (isDarkMode ? 'dark' : 'light'));
}
