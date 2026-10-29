import { useSettingsStore } from '../state/useSettingsStore';

export const DarkTheme = {
  background: '#0D0E12',
  surface: '#16181F',
  surfaceElevated: '#1E212B',
  card: '#16181F',
  cardBorder: '#2D313E',
  textPrimary: '#FFFFFF',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#2D313E',
  accentPrimary: '#6366F1',
  accentSecondary: '#10B981',
  accentWarning: '#F59E0B',
  accentDanger: '#EF4444',
  inputBg: '#1E212B',
  inputBorder: '#2D313E',
  chipBg: '#1E212B',
  chipBorder: '#2D313E',
  navBg: 'rgba(22, 24, 31, 0.96)',
  navBorder: '#2D313E',
  activeTabBg: 'rgba(99, 102, 241, 0.16)',
  activeTabText: '#6366F1',
  shadowColor: '#000000',
  isDark: true,
};

export const LightTheme = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  accentPrimary: '#4F46E5',
  accentSecondary: '#059669',
  accentWarning: '#D97706',
  accentDanger: '#DC2626',
  inputBg: '#F1F5F9',
  inputBorder: '#CBD5E1',
  chipBg: '#F1F5F9',
  chipBorder: '#CBD5E1',
  navBg: 'rgba(255, 255, 255, 0.96)',
  navBorder: '#E2E8F0',
  activeTabBg: 'rgba(79, 70, 229, 0.12)',
  activeTabText: '#4F46E5',
  shadowColor: '#64748B',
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
    backgroundDark: '#0D0E12',
    surfaceDark: '#16181F',
    surfaceElevated: '#1E212B',
    accentPrimary: '#6366F1',
    accentSecondary: '#10B981',
    accentWarning: '#F59E0B',
    accentDanger: '#EF4444',
    error: '#EF4444',
    warning: '#F59E0B',
    success: '#10B981',
    textPrimary: '#FFFFFF',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    borderDark: '#2D313E',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  borderRadius: {
    sm: 6,
    md: 10,
    lg: 16,
    full: 9999,
  },
};
