import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { getSemanticToneColors, type SemanticTone } from '../themeHelpers';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  tone?: SemanticTone;
}

interface SettingsSegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: ViewStyle;
}

/**
 * Standardized segmented control for mode/tier/filter selection across settings pages.
 */
export function SettingsSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SettingsSegmentedControlProps<T>): React.ReactElement {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
        style,
      ]}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        const toneColor =
          option.tone && option.tone !== 'primary'
            ? getSemanticToneColors(theme, option.tone).text
            : theme.accentPrimary;

        return (
          <TouchableOpacity
            key={option.value}
            style={[
              styles.button,
              isSelected && [
                styles.buttonActive,
                {
                  backgroundColor: toneColor,
                  shadowColor: theme.shadowColor,
                },
              ],
            ]}
            onPress={() => {
              triggerHaptic('selection');
              onChange(option.value);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: isSelected }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text
              style={[
                styles.label,
                {
                  color: isSelected ? theme.primaryActionText : theme.textSecondary,
                  fontWeight: isSelected ? '700' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    padding: 3,
    gap: 4,
    marginTop: 6,
  },
  button: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: DesignTokens.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 2,
    elevation: 2,
  },
  label: {
    ...SettingsTypography.segmentedText,
  },
});
