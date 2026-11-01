import { Platform } from 'react-native';
import { useSettingsStore, type ThemeId } from '../state/useSettingsStore';
export type { ThemeId };

export const FontFamily = Platform.select({
  ios: 'System',
  android: 'Roboto',
  default: 'System',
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
  h1: {
    fontFamily: FontFamily,
    fontSize: 28,
    fontWeight: '700' as const,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  h2: {
    fontFamily: FontFamily,
    fontSize: 22,
    fontWeight: '700' as const,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  h3: {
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

export const WhiteBlueTheme = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#EFF6FF',
  card: '#FFFFFF',
  cardBorder: '#DBEAFE',
  textPrimary: '#0F172A',
  textSecondary: '#475467',
  textMuted: '#64748B',
  border: '#DBEAFE',
  accentPrimary: '#2563EB',
  primaryActionText: '#FFFFFF',
  accentSecondary: '#059669',
  accentWarning: '#D97706',
  accentDanger: '#DC2626',
  inputBg: '#F0F7FF',
  inputBorder: '#BFDBFE',
  chipBg: '#EFF6FF',
  chipBorder: '#BFDBFE',
  navBg: 'rgba(255, 255, 255, 0.98)',
  navBorder: '#E2E8F0',
  activeTabBg: 'rgba(37, 99, 235, 0.12)',
  activeTabText: '#2563EB',
  shadowColor: '#64748B',
  isDark: false,
};

export const LightTheme = WhiteBlueTheme;

export const NavySilverTheme = {
  background: '#131D33',
  surface: '#1A2744',
  surfaceElevated: '#223356',
  card: '#192642',
  cardBorder: '#2C3E63',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#2C3E63',
  accentPrimary: '#C2CBD8',
  primaryActionText: '#0F172A',
  accentSecondary: '#38BDF8',
  accentWarning: '#FBBF24',
  accentDanger: '#F87171',
  inputBg: '#15223A',
  inputBorder: '#2D4168',
  chipBg: '#1E2D4A',
  chipBorder: '#33476E',
  navBg: 'rgba(19, 29, 51, 0.98)',
  navBorder: '#253554',
  activeTabBg: 'rgba(194, 203, 216, 0.16)',
  activeTabText: '#C2CBD8',
  shadowColor: '#000000',
  isDark: true,
};

export const TealSilverTheme = {
  background: '#10272D',
  surface: '#17373F',
  surfaceElevated: '#1E444E',
  card: '#15343B',
  cardBorder: '#27545E',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#27545E',
  accentPrimary: '#C2CBD8',
  primaryActionText: '#081D22',
  accentSecondary: '#2DD4BF',
  accentWarning: '#FBBF24',
  accentDanger: '#F87171',
  inputBg: '#122E35',
  inputBorder: '#27545E',
  chipBg: '#1B3E46',
  chipBorder: '#2E636F',
  navBg: 'rgba(16, 39, 45, 0.98)',
  navBorder: '#204750',
  activeTabBg: 'rgba(194, 203, 216, 0.16)',
  activeTabText: '#C2CBD8',
  shadowColor: '#000000',
  isDark: true,
};

export type AppTheme = typeof DarkTheme;

export function getTheme(themeOrDark: ThemeId | boolean): AppTheme {
  if (typeof themeOrDark === 'boolean') {
    return themeOrDark ? DarkTheme : WhiteBlueTheme;
  }
  switch (themeOrDark) {
    case 'navy_silver':
      return NavySilverTheme;
    case 'teal_silver':
      return TealSilverTheme;
    case 'white_blue':
    case 'light':
      return WhiteBlueTheme;
    case 'dark':
    default:
      return DarkTheme;
  }
}

export function useTheme(): AppTheme {
  const themeId = useSettingsStore((s) => s.themeId);
  const isDarkMode = useSettingsStore((s) => s.isDarkMode);
  return getTheme(themeId || (isDarkMode ? 'dark' : 'white_blue'));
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
