import { Platform, TextStyle } from 'react-native';

/**
 * Universal Font Family definition
 */
export const FontFamily = {
  sans: Platform.select({
    ios: 'System',
    android: 'Roboto',
    default: 'System',
  }) as string,
  mono: 'monospace' as string,
};

/**
 * Standard modular font sizes across the application
 */
export const FontSizes = {
  tiny: 10,    // status badges, micro tags, chip indicators
  xs: 11,      // section headers, small metadata, captions
  sm: 12,      // chips, secondary tags, small controls, segmented buttons
  sub: 13,     // action links, descriptions, secondary values, timestamps
  base: 14,    // default reading text, compact body, table values
  md: 15,      // standard row titles, card titles, input text, body
  lg: 16,      // emphasized titles, prominent list headers
  xl: 18,      // subheadings, modal titles
  xxl: 20,     // screen titles, sub-page headers
  display: 24, // hero titles, page banners
} as const;

/** Alias for singular FontSize */
export const FontSize = FontSizes;

/**
 * Standard modular font weights
 */
export const FontWeights = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
} as const;

/** Alias for singular FontWeight */
export const FontWeight = FontWeights;

/**
 * Standard modular line heights
 */
export const LineHeights = {
  tiny: 14,
  xs: 15,
  sm: 16,
  sub: 18,
  base: 20,
  md: 22,
  lg: 22,
  xl: 24,
  xxl: 28,
  display: 32,
} as const;

/** Alias for singular LineHeight */
export const LineHeight = LineHeights;

/**
 * Standard modular letter spacings
 */
export const LetterSpacings = {
  tight: -0.3,
  snug: -0.15,
  normal: 0,
  wide: 0.2,
  wider: 0.5,
} as const;

/** Alias for singular LetterSpacing */
export const LetterSpacing = LetterSpacings;

/**
 * Standard semantic typography presets across all pages and sub-pages
 */
export const SettingsTypography = {
  screenTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xxl,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.xxl,
    letterSpacing: LetterSpacings.tight,
  } as TextStyle,
  screenSubtitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  sectionHeader: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.wider,
    textTransform: 'uppercase' as const,
  } as TextStyle,
  rowTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.snug,
  } as TextStyle,
  rowSubtitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  rowValue: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.base,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  rowValueActive: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.base,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  actionText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  segmentedText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  segmentedTextActive: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  badgeText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.tiny,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.tiny,
    letterSpacing: LetterSpacings.wider,
    textTransform: 'uppercase' as const,
  } as TextStyle,
  chipText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  cardTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.snug,
  } as TextStyle,
  cardSubtitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  caption: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  code: {
    fontFamily: FontFamily.mono,
    fontSize: FontSizes.sub,
    lineHeight: LineHeights.sub,
  } as TextStyle,
} as const;

/**
 * Standard typography presets for Chatbot screens and message bubbles
 */
export const ChatTypography = {
  userBubble: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  assistantBubble: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  assistantLabel: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.wider,
  } as TextStyle,
  heading: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.xl,
    letterSpacing: LetterSpacings.snug,
  } as TextStyle,
  listMarker: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.md,
  } as TextStyle,
  codeBlock: {
    fontFamily: FontFamily.mono,
    fontSize: FontSizes.sub,
    lineHeight: LineHeights.sub,
  } as TextStyle,
  thinking: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sub,
  } as TextStyle,
  meta: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.tiny,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.tiny,
  } as TextStyle,
  actionButton: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.sub,
  } as TextStyle,
} as const;

/**
 * Standard typography presets for Voice assistant screens and orbs
 */
export const VoiceTypography = {
  spokenSentence: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xxl,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.xxl,
    letterSpacing: LetterSpacings.tight,
    textAlign: 'center' as const,
  } as TextStyle,
  transcription: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.xl,
    letterSpacing: LetterSpacings.snug,
    textAlign: 'center' as const,
  } as TextStyle,
  pillLabel: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.wider,
    textTransform: 'uppercase' as const,
  } as TextStyle,
  statusLabel: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.wide,
  } as TextStyle,
  badgeText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.wider,
  } as TextStyle,
} as const;

/**
 * Standard typography presets for History drawer and history screens
 */
export const HistoryTypography = {
  itemTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.base,
    letterSpacing: LetterSpacings.snug,
  } as TextStyle,
  snippet: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  date: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
  sectionHeader: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.wider,
    textTransform: 'uppercase' as const,
  } as TextStyle,
  dialogTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xl,
    letterSpacing: LetterSpacings.snug,
  } as TextStyle,
  dialogDescription: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  } as TextStyle,
} as const;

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
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.display,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.display,
    letterSpacing: -0.5,
  },
  title: SettingsTypography.screenTitle,
  heading: {
    fontFamily: FontFamily.sans,
    fontSize: 17,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xl,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  },
  bodyMedium: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  },
  secondary: SettingsTypography.screenSubtitle,
  caption: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.wide,
  },
  largeTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.display,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.display,
    letterSpacing: -0.5,
  },
  screenTitle: SettingsTypography.screenTitle,
  sectionTitle: {
    fontFamily: FontFamily.sans,
    fontSize: 17,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xl,
    letterSpacing: -0.2,
  },
  h1: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.display,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.display,
    letterSpacing: -0.5,
  },
  h2: SettingsTypography.screenTitle,
  h3: {
    fontFamily: FontFamily.sans,
    fontSize: 17,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xl,
    letterSpacing: -0.2,
  },
  smallMeta: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.wide,
  },
  pageTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.display,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.display,
    letterSpacing: -0.5,
  },
  sectionHeader: SettingsTypography.sectionHeader,
  cardTitle: SettingsTypography.cardTitle,
  cardSubtitle: SettingsTypography.cardSubtitle,
  bodyBold: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  },
  input: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  },
  button: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
  },
  buttonSmall: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.sub,
    letterSpacing: LetterSpacings.normal,
  },
  navLabel: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.wide,
  },
  navLabelActive: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.wide,
  },
  statusBadge: SettingsTypography.badgeText,
  code: SettingsTypography.code,
};
