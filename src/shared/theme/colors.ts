import type { ThemeId } from '../../types/theme';

// Minimalist Dark Theme
export const brandColors = {
  youtube: '#FF0000',
  whatsapp: '#25D366',
  telegram: '#229ED9',
  google: '#4285F4',
  music: '#A855F7',
  maps: '#10B981',
  phone: '#3B82F6',
  sms: '#06B6D4',
} as const;

export type BrandColorKey = keyof typeof brandColors;

export const DarkTheme = {
  background: '#101113',
  surface: '#1C1D21',
  surfaceElevated: '#26282E',
  card: '#1C1D21',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  glassBg: '#1C1D21',
  glassBgSecondary: '#26282E',
  glassBgElevated: '#26282E',
  glassTint: 'rgba(28, 29, 33, 0.72)',
  glassTintSecondary: 'rgba(38, 40, 46, 0.62)',
  glassTintElevated: 'rgba(38, 40, 46, 0.80)',
  glassBorder: 'rgba(255, 255, 255, 0.08)',
  glassBorderStrong: 'rgba(255, 255, 255, 0.16)',
  glassHighlight: 'rgba(255, 255, 255, 0.14)',
  glassOverlay: 'rgba(10, 11, 13, 0.72)',
  textPrimary: '#F5F5F5',
  textSecondary: '#A1A1AA',
  textMuted: '#8E8E93',
  border: 'rgba(255, 255, 255, 0.08)',
  borderMuted: 'rgba(255, 255, 255, 0.05)',
  accentPrimary: '#9292FF',
  accentSoft: 'rgba(146, 146, 255, 0.12)',
  primaryActionText: '#101113',
  accentSecondary: '#10B981',
  successSoft: 'rgba(16, 185, 129, 0.14)',
  accentWarning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  accentDanger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.14)',
  inputBg: '#222327',
  inputBorder: 'rgba(255, 255, 255, 0.10)',
  chipBg: '#26282E',
  chipBorder: 'rgba(255, 255, 255, 0.10)',
  navBg: '#141518',
  navBorder: 'rgba(255, 255, 255, 0.08)',
  activeTabBg: 'rgba(146, 146, 255, 0.12)',
  activeTabText: '#9292FF',
  shadowColor: '#000000',
  isDark: true,
};

// Adaptive Glassmorphism Light Theme
export const LightTheme = {
  background: '#F7F7F8',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  card: '#FFFFFF',
  cardBorder: 'rgba(0, 0, 0, 0.06)',
  glassBg: '#FFFFFF',
  glassBgSecondary: '#F1F2F4',
  glassBgElevated: '#FFFFFF',
  glassTint: 'rgba(255, 255, 255, 0.74)',
  glassTintSecondary: 'rgba(241, 242, 244, 0.70)',
  glassTintElevated: 'rgba(255, 255, 255, 0.84)',
  glassBorder: 'rgba(0, 0, 0, 0.06)',
  glassBorderStrong: 'rgba(255, 255, 255, 0.90)',
  glassHighlight: 'rgba(255, 255, 255, 0.85)',
  glassOverlay: 'rgba(16, 17, 19, 0.45)',
  textPrimary: '#171717',
  textSecondary: '#666666',
  textMuted: '#6E6E73',
  border: 'rgba(0, 0, 0, 0.06)',
  borderMuted: 'rgba(0, 0, 0, 0.04)',
  accentPrimary: '#5656D8',
  accentSoft: 'rgba(86, 86, 216, 0.09)',
  primaryActionText: '#FFFFFF',
  accentSecondary: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.10)',
  accentWarning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.10)',
  accentDanger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  inputBg: '#FFFFFF',
  inputBorder: 'rgba(0, 0, 0, 0.08)',
  chipBg: '#F1F2F4',
  chipBorder: 'rgba(0, 0, 0, 0.06)',
  navBg: '#F7F7F8',
  navBorder: 'rgba(0, 0, 0, 0.06)',
  activeTabBg: 'rgba(86, 86, 216, 0.09)',
  activeTabText: '#5656D8',
  shadowColor: '#000000',
  isDark: false,
};

// Distinct Theme Variants
export const WhiteBlueTheme: AppTheme = {
  ...LightTheme,
  background: '#EFF4FB',
  surface: '#FFFFFF',
  surfaceElevated: '#F8FBFF',
  card: '#FFFFFF',
  cardBorder: 'rgba(37, 99, 235, 0.12)',
  glassBg: '#FFFFFF',
  glassBgSecondary: '#E5EEF9',
  glassBgElevated: '#FFFFFF',
  glassTint: 'rgba(255, 255, 255, 0.76)',
  glassTintSecondary: 'rgba(229, 238, 249, 0.70)',
  glassTintElevated: 'rgba(248, 251, 255, 0.86)',
  glassBorder: 'rgba(37, 99, 235, 0.14)',
  glassBorderStrong: 'rgba(255, 255, 255, 0.92)',
  glassHighlight: 'rgba(255, 255, 255, 0.90)',
  accentPrimary: '#2563EB',
  accentSoft: 'rgba(37, 99, 235, 0.10)',
  inputBg: '#FFFFFF',
  inputBorder: 'rgba(37, 99, 235, 0.16)',
  chipBg: '#E5EEF9',
  chipBorder: 'rgba(37, 99, 235, 0.14)',
  navBg: '#EFF4FB',
  navBorder: 'rgba(37, 99, 235, 0.12)',
  activeTabBg: 'rgba(37, 99, 235, 0.12)',
  activeTabText: '#1D4ED8',
};

export const NavySilverTheme: AppTheme = {
  ...DarkTheme,
  background: '#0B1220',
  surface: '#131D31',
  surfaceElevated: '#1B2740',
  card: '#131D31',
  cardBorder: 'rgba(148, 163, 184, 0.16)',
  glassBg: '#131D31',
  glassBgSecondary: '#1B2740',
  glassBgElevated: '#1E2C47',
  glassTint: 'rgba(19, 29, 49, 0.74)',
  glassTintSecondary: 'rgba(27, 39, 64, 0.64)',
  glassTintElevated: 'rgba(30, 44, 71, 0.82)',
  glassBorder: 'rgba(148, 163, 184, 0.18)',
  glassBorderStrong: 'rgba(148, 163, 184, 0.28)',
  glassHighlight: 'rgba(226, 232, 240, 0.18)',
  accentPrimary: '#60A5FA',
  accentSoft: 'rgba(96, 165, 250, 0.14)',
  primaryActionText: '#0B1220',
  inputBg: '#162238',
  inputBorder: 'rgba(148, 163, 184, 0.20)',
  chipBg: '#1B2740',
  chipBorder: 'rgba(148, 163, 184, 0.18)',
  navBg: '#0E1729',
  navBorder: 'rgba(148, 163, 184, 0.14)',
  activeTabBg: 'rgba(96, 165, 250, 0.16)',
  activeTabText: '#93C5FD',
};

export const TealSilverTheme: AppTheme = {
  ...DarkTheme,
  background: '#091517',
  surface: '#102226',
  surfaceElevated: '#173035',
  card: '#102226',
  cardBorder: 'rgba(94, 234, 212, 0.14)',
  glassBg: '#102226',
  glassBgSecondary: '#173035',
  glassBgElevated: '#1B383E',
  glassTint: 'rgba(16, 34, 38, 0.74)',
  glassTintSecondary: 'rgba(23, 48, 53, 0.64)',
  glassTintElevated: 'rgba(27, 56, 62, 0.82)',
  glassBorder: 'rgba(94, 234, 212, 0.16)',
  glassBorderStrong: 'rgba(94, 234, 212, 0.26)',
  glassHighlight: 'rgba(153, 246, 228, 0.16)',
  accentPrimary: '#2DD4BF',
  accentSoft: 'rgba(45, 212, 191, 0.14)',
  primaryActionText: '#091517',
  inputBg: '#13282C',
  inputBorder: 'rgba(94, 234, 212, 0.18)',
  chipBg: '#173035',
  chipBorder: 'rgba(94, 234, 212, 0.16)',
  navBg: '#0C1B1E',
  navBorder: 'rgba(94, 234, 212, 0.12)',
  activeTabBg: 'rgba(45, 212, 191, 0.16)',
  activeTabText: '#5EEAD4',
};

export type AppTheme = typeof DarkTheme;

export function getTheme(themeOrDark: ThemeId | boolean): AppTheme {
  if (typeof themeOrDark === 'boolean') {
    return themeOrDark ? DarkTheme : LightTheme;
  }
  switch (themeOrDark) {
    case 'navy_silver':
      return NavySilverTheme;
    case 'teal_silver':
      return TealSilverTheme;
    case 'dark':
      return DarkTheme;
    case 'white_blue':
      return WhiteBlueTheme;
    case 'light':
    default:
      return LightTheme;
  }
}
