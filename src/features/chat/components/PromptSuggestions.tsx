import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { useTheme, DesignTokens, Typography, FontWeights } from '../../../shared/theme';
import { triggerHaptic } from '../../../shared/utils/haptics';

const DEFAULT_SUGGESTIONS = [
  'What can you do?',
  'Explain machine learning',
  'Tell me a tech fact',
] as const;

export interface PromptSuggestionsProps {
  onSelectSuggestion?: (prompt: string) => void;
}

export const PromptSuggestions: React.FC<PromptSuggestionsProps> = ({
  onSelectSuggestion,
}) => {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: theme.accentSoft,
            borderColor: theme.glassBorderStrong,
            borderWidth: 1,
          },
        ]}
      >
        <AppIcon name="sparkles" size={26} color={theme.accentPrimary} strokeWidth={1.8} />
      </View>

      <Text style={[styles.title, { color: theme.textPrimary }]} accessibilityRole="header">
        How can I help you today?
      </Text>
      <Text style={[styles.description, { color: theme.textSecondary }]}>
        Your private on-device AI assistant.
      </Text>

      <View style={styles.chipsRow}>
        {DEFAULT_SUGGESTIONS.map((prompt) => (
          <TouchableOpacity
            key={prompt}
            style={[
              styles.chip,
              {
                backgroundColor: theme.glassTint,
                borderColor: theme.glassBorderStrong,
              },
            ]}
            onPress={() => {
              triggerHaptic('light');
              onSelectSuggestion?.(prompt);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`Suggested prompt: ${prompt}`}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          >
            <Text style={[styles.chipText, { color: theme.textSecondary }]}>
              {prompt}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.xl,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: DesignTokens.spacing.md,
  },
  title: {
    ...Typography.heading,
    fontSize: 22,
    fontWeight: FontWeights.semibold,
    textAlign: 'center',
    marginBottom: DesignTokens.spacing.xs,
  },
  description: {
    ...Typography.bodyMedium,
    textAlign: 'center',
    marginBottom: DesignTokens.spacing.lg,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: DesignTokens.spacing.sm,
    maxWidth: 360,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: {
    ...Typography.bodyMedium,
    fontSize: 13,
  },
});
