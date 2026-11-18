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

// Minimalist Light Theme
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

// Backward compatibility aliases
export const WhiteBlueTheme = LightTheme;
export const NavySilverTheme = DarkTheme;
export const TealSilverTheme = DarkTheme;

export type AppTheme = typeof DarkTheme;

export function getTheme(themeOrDark: ThemeId | boolean): AppTheme {
  if (typeof themeOrDark === 'boolean') {
    return themeOrDark ? DarkTheme : LightTheme;
  }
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
