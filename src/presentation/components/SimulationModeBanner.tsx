import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';
import { useTheme, DesignTokens } from '../../shared/theme';

export const SimulationModeBanner: React.FC = () => {
  const theme = useTheme();
  if (!isExpoGo) return null;

  return (
    <View style={[styles.banner, { backgroundColor: theme.activeTabBg, borderColor: theme.cardBorder }]}>
      <Text style={[styles.badge, { backgroundColor: theme.accentPrimary, color: theme.primaryActionText }]}>SIMULATION</Text>
      <Text style={[styles.text, { color: theme.textSecondary }]}>
        On-device inference requires the installed Android app build.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    color: DesignTokens.colors.textPrimary,
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  text: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 11,
    flex: 1,
  },
  bold: {
    fontWeight: '700',
    color: DesignTokens.colors.textPrimary,
  },
});
