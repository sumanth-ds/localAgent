import { Platform, TextStyle } from 'react-native';

export const FontFamily = Platform.select({
  ios: 'System',
  android: 'Roboto',
  default: 'System',
});

export const Typography: Record<string, TextStyle> & {
  display: TextStyle;
  title: TextStyle;
  heading: TextStyle;
  body: TextStyle;
  bodyMedium: TextStyle;
  secondary: TextStyle;
  caption: TextStyle;
  largeTitle: TextStyle;
  screenTitle: TextStyle;
  sectionTitle: TextStyle;
  h1: TextStyle;
  h2: TextStyle;
  h3: TextStyle;
  smallMeta: TextStyle;
  pageTitle: TextStyle;
  sectionHeader: TextStyle;
  cardTitle: TextStyle;
  cardSubtitle: TextStyle;
  bodyBold: TextStyle;
  input: TextStyle;
  button: TextStyle;
  buttonSmall: TextStyle;
  navLabel: TextStyle;
  navLabelActive: TextStyle;
  statusBadge: TextStyle;
  code: TextStyle;
} = {
  display: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  title: {
    fontFamily: FontFamily,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  heading: {
    fontFamily: FontFamily,
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
    letterSpacing: 0,
  },
  bodyMedium: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 22,
    letterSpacing: 0,
  },
  secondary: {
    fontFamily: FontFamily,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
    letterSpacing: 0,
  },
  caption: {
    fontFamily: FontFamily,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 16,
    letterSpacing: 0.3,
  },
  largeTitle: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  screenTitle: {
    fontFamily: FontFamily,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontFamily: FontFamily,
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  h1: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  h2: {
    fontFamily: FontFamily,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  h3: {
    fontFamily: FontFamily,
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  smallMeta: {
    fontFamily: FontFamily,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 16,
    letterSpacing: 0.3,
  },
  pageTitle: {
    fontFamily: FontFamily,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  sectionHeader: {
    fontFamily: FontFamily,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 16,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: -0.1,
  },
  cardSubtitle: {
    fontFamily: FontFamily,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
    letterSpacing: 0,
  },
  bodyBold: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: 0,
  },
  input: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
    letterSpacing: 0,
  },
  button: {
    fontFamily: FontFamily,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: 0,
  },
  buttonSmall: {
    fontFamily: FontFamily,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    letterSpacing: 0,
  },
  navLabel: {
    fontFamily: FontFamily,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    letterSpacing: 0.2,
  },
  navLabelActive: {
    fontFamily: FontFamily,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
    letterSpacing: 0.2,
  },
  statusBadge: {
    fontFamily: FontFamily,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  code: {
    fontSize: 13,
    fontFamily: 'monospace',
    lineHeight: 18,
  },
};
