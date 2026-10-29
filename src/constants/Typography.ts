import { StyleSheet, TextStyle } from 'react-native';

export const Typography: Record<string, TextStyle> = {
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
  },
  bodyBold: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '700',
  },
  secondary: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  input: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
  },
  button: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  buttonSmall: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  navLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  navLabelActive: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  statusBadge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  caption: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
  },
  code: {
    fontSize: 12,
    fontFamily: 'monospace',
    lineHeight: 17,
  },
};
