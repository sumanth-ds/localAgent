import { Platform } from 'react-native';
import { useSettingsStore, type ThemeId } from '../state/useSettingsStore';
export type { ThemeId };

export const FontFamily = Platform.select({
  ios: 'System',
  android: 'Roboto',
  default: 'System',
});

// Minimalist Typography System - Consolidated & Simplified
export const Typography = {
  display: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  title: {
    fontFamily: FontFamily,
    fontSize: 20,
    fontWeight: '700' as const,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  heading: {
    fontFamily: FontFamily,
    fontSize: 17,
    fontWeight: '600' as const,
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 22,
    letterSpacing: 0,
  },
  bodyMedium: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '500' as const,
    lineHeight: 22,
    letterSpacing: 0,
  },
  secondary: {
    fontFamily: FontFamily,
    fontSize: 13,
    fontWeight: '400' as const,
    lineHeight: 18,
    letterSpacing: 0,
  },
  caption: {
    fontFamily: FontFamily,
    fontSize: 11,
    fontWeight: '500' as const,
    lineHeight: 16,
    letterSpacing: 0.3,
  },
  // Backward compatibility aliases
  largeTitle: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  screenTitle: {
    fontFamily: FontFamily,
    fontSize: 20,
    fontWeight: '700' as const,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontFamily: FontFamily,
    fontSize: 17,
    fontWeight: '600' as const,
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  h1: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  h2: {
    fontFamily: FontFamily,
    fontSize: 20,
    fontWeight: '700' as const,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  h3: {
    fontFamily: FontFamily,
    fontSize: 17,
    fontWeight: '600' as const,
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  smallMeta: {
    fontFamily: FontFamily,
    fontSize: 11,
    fontWeight: '500' as const,
    lineHeight: 16,
    letterSpacing: 0.3,
  },
};

// Minimalist Dark Theme - Consolidated
export const DarkTheme = {
  background: '#0F172A',
  surface: '#1E293B',
  surfaceElevated: '#334155',
  card: '#1E293B',
  cardBorder: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#334155',
  borderMuted: '#1E293B',
  accentPrimary: '#818CF8',
  primaryActionText: '#0F172A',
  accentSecondary: '#10B981',
  accentWarning: '#F59E0B',
  accentDanger: '#EF4444',
  inputBg: '#1E293B',
  inputBorder: '#334155',
  chipBg: '#334155',
  chipBorder: '#475569',
  navBg: 'rgba(15, 23, 42, 0.98)',
  navBorder: '#334155',
  activeTabBg: 'rgba(129, 140, 248, 0.12)',
  activeTabText: '#818CF8',
  shadowColor: '#000000',
  isDark: true,
};

// Minimalist Light Theme - Consolidated
export const LightTheme = {
  background: '#FFFFFF',
  surface: '#F8FAFC',
  surfaceElevated: '#F1F5F9',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  borderMuted: '#F1F5F9',
  accentPrimary: '#6366F1',
  primaryActionText: '#FFFFFF',
  accentSecondary: '#059669',
  accentWarning: '#D97706',
  accentDanger: '#DC2626',
  inputBg: '#FFFFFF',
  inputBorder: '#E2E8F0',
  chipBg: '#F1F5F9',
  chipBorder: '#E2E8F0',
  navBg: 'rgba(255, 255, 255, 0.98)',
  navBorder: '#E2E8F0',
  activeTabBg: 'rgba(99, 102, 241, 0.12)',
  activeTabText: '#6366F1',
  shadowColor: '#64748B',
  isDark: false,
};

// Backward compatibility
export const WhiteBlueTheme = LightTheme;
export const NavySilverTheme = DarkTheme;
export const TealSilverTheme = DarkTheme;

export type AppTheme = typeof DarkTheme;

export function getTheme(themeOrDark: ThemeId | boolean): AppTheme {
  if (typeof themeOrDark === 'boolean') {
    return themeOrDark ? DarkTheme : LightTheme;
  }
  // Consolidate all dark variants to DarkTheme, all light to LightTheme
  switch (themeOrDark) {
    case 'navy_silver':
    case 'teal_silver':
    case 'dark':
      return DarkTheme;
    case 'white_blue':
    case 'light':
    default:
      return LightTheme;
  }
}

export function useTheme(): AppTheme {
  const themeId = useSettingsStore((s) => s.themeId);
  const isDarkMode = useSettingsStore((s) => s.isDarkMode);
  return getTheme(themeId || (isDarkMode ? 'dark' : 'light'));
}

// Minimalist Design Tokens - Simplified & Consistent
export const DesignTokens = {
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
  },
  borderRadius: {
    sm: 8,
    md: 12,
    lg: 16,
    full: 9999,
  },
  // Deprecated - use theme colors directly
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
};
