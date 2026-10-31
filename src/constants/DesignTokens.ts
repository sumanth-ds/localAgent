import { Platform } from 'react-native';
import { useSettingsStore } from '../state/useSettingsStore';

export const FontFamily = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'sans-serif',
});

export const Typography = {
  largeTitle: {
    fontFamily: FontFamily,
    fontSize: 28,
    fontWeight: '600' as const,
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  screenTitle: {
    fontFamily: FontFamily,
    fontSize: 22,
    fontWeight: '600' as const,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontFamily: FontFamily,
    fontSize: 18,
    fontWeight: '600' as const,
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 22,
  },
  bodyMedium: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '500' as const,
    lineHeight: 22,
  },
  secondary: {
    fontFamily: FontFamily,
    fontSize: 14,
    fontWeight: '400' as const,
    lineHeight: 20,
  },
  smallMeta: {
    fontFamily: FontFamily,
    fontSize: 12,
    fontWeight: '500' as const,
    lineHeight: 16,
    letterSpacing: 0.2,
  },
};

export const DarkTheme = {
  background: '#090A0F',
  surface: '#11131B',
  surfaceElevated: '#171A24',
  card: '#141721',
  cardBorder: '#202432',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#1F2330',
  accentPrimary: '#C2CBD8',
  primaryActionText: '#111318',
  accentSecondary: '#10B981',
  accentWarning: '#F59E0B',
  accentDanger: '#EF4444',
  inputBg: '#141722',
  inputBorder: '#202433',
  chipBg: '#171A26',
  chipBorder: '#222636',
  navBg: 'rgba(15, 17, 24, 0.98)',
  navBorder: '#1E2230',
  activeTabBg: 'rgba(194, 203, 216, 0.12)',
  activeTabText: '#C2CBD8',
  shadowColor: '#000000',
  isDark: true,
};

export const LightTheme = {
  background: '#F5F6FA',
  surface: '#FFFFFF',
  surfaceElevated: '#F0F2F7',
  card: '#FFFFFF',
  cardBorder: '#E3E7EF',
  textPrimary: '#0F172A',
  textSecondary: '#475467',
  textMuted: '#667085',
  border: '#E3E7EF',
  accentPrimary: '#5145CD',
  primaryActionText: '#FFFFFF',
  accentSecondary: '#059669',
  accentWarning: '#D97706',
  accentDanger: '#DC2626',
  inputBg: '#F7F8FB',
  inputBorder: '#D7DCE6',
  chipBg: '#F0F2F7',
  chipBorder: '#DDE2EB',
  navBg: 'rgba(255, 255, 255, 0.98)',
  navBorder: '#E2E8F0',
  activeTabBg: 'rgba(81, 69, 205, 0.09)',
  activeTabText: '#5145CD',
  shadowColor: '#667085',
  isDark: false,
};

export function getTheme(isDarkMode: boolean) {
  return isDarkMode ? DarkTheme : LightTheme;
}

export function useTheme() {
  const isDarkMode = useSettingsStore((s) => s.isDarkMode);
  return getTheme(isDarkMode);
}

export const DesignTokens = {
  colors: {
    backgroundDark: '#090A0F',
    surfaceDark: '#11131B',
    surfaceElevated: '#171A24',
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
    borderDark: '#1F2330',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 28,
  },
  borderRadius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    full: 9999,
  },
};
