import React from 'react';
import { View, Text, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../constants/DesignTokens';
import { getSemanticToneColors, type SemanticTone } from '../themeHelpers';

interface SettingsStatusBadgeProps {
  label: string;
  tone?: SemanticTone;
  showDot?: boolean;
  style?: ViewStyle;
}

/**
 * Standardized status badge/pill for settings rows, headers, and cards.
 */
export const SettingsStatusBadge: React.FC<SettingsStatusBadgeProps> = ({
  label,
  tone = 'neutral',
  showDot = false,
  style,
}) => {
  const theme = useTheme();
  const toneColors = getSemanticToneColors(theme, tone);

  return (
    <View style={[styles.badge, { backgroundColor: toneColors.background }, style]}>
      {showDot ? <View style={[styles.dot, { backgroundColor: toneColors.text }]} /> : null}
      <Text style={[styles.text, { color: toneColors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: 4,
    borderRadius: DesignTokens.borderRadius.full,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    ...SettingsTypography.badgeText,
  },
});
