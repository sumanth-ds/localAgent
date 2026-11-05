import { useSettingsStore, type ThemeId } from '../../state/useSettingsStore';
import { DarkTheme, LightTheme, WhiteBlueTheme, NavySilverTheme, TealSilverTheme, getTheme, type AppTheme } from './colors';
import {
  Typography,
  SettingsTypography,
  ChatTypography,
  VoiceTypography,
  HistoryTypography,
  FontFamily,
  FontSizes,
  FontWeights,
  LineHeights,
  LetterSpacings,
} from './typography';
import { spacing } from './spacing';
import { borderRadius } from './radius';

export {
  DarkTheme,
  LightTheme,
  WhiteBlueTheme,
  NavySilverTheme,
  TealSilverTheme,
  getTheme,
  Typography,
  SettingsTypography,
  ChatTypography,
  VoiceTypography,
  HistoryTypography,
  FontFamily,
  FontSizes,
  FontWeights,
  LineHeights,
  LetterSpacings,
  spacing,
  borderRadius,
};
export type { AppTheme, ThemeId };

export function useTheme(): AppTheme {
  const themeId = useSettingsStore((s) => s.themeId);
  const isDarkMode = useSettingsStore((s) => s.isDarkMode);
  return getTheme(themeId || (isDarkMode ? 'dark' : 'light'));
}

export const DesignTokens = {
  spacing,
  borderRadius,
  typography: SettingsTypography,
  fontSizes: FontSizes,
  fontWeights: FontWeights,
  lineHeights: LineHeights,
  letterSpacings: LetterSpacings,
  colors: {
    backgroundDark: '#0F172A',
    surfaceDark: '#1E293B',
    surfaceElevated: '#334155',
    accentPrimary: '#6366F1',
    accentSecondary: '#10B981',
    accentWarning: '#F59E0B',
    accentDanger: '#EF4444',
    error: '#EF4444',
    warning: '#F59E0B',
    success: '#10B981',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    borderDark: '#334155',
  },
} as const;
