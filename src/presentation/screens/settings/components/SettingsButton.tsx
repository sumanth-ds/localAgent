import React from 'react';
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon, type IconName } from '../../../components/AppIcon';
import { getSemanticToneColors } from '../themeHelpers';

export type SettingsButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface SettingsButtonProps {
  label: string;
  onPress: () => void;
  variant?: SettingsButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

/**
 * Standardized action button for settings pages using active theme colors.
 */
export const SettingsButton: React.FC<SettingsButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
}) => {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  const getColors = () => {
    switch (variant) {
      case 'danger': {
        const danger = getSemanticToneColors(theme, 'danger');
        return {
          bg: danger.background,
          border: danger.border,
          text: danger.text,
          borderWidth: 1,
        };
      }
      case 'secondary':
        return {
          bg: theme.surfaceElevated,
          border: theme.border,
          text: theme.textPrimary,
          borderWidth: 1,
        };
      case 'ghost':
        return {
          bg: 'transparent',
          border: 'transparent',
          text: theme.accentPrimary,
          borderWidth: 0,
        };
      case 'primary':
      default:
        return {
          bg: theme.accentPrimary,
          border: theme.accentPrimary,
          text: theme.primaryActionText,
          borderWidth: 0,
        };
    }
  };

  const colors = getColors();

  return (
    <TouchableOpacity
      style={[
        styles.button,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          borderWidth: colors.borderWidth,
          opacity: isDisabled ? 0.55 : 1,
        },
        style,
      ]}
      onPress={() => {
        triggerHaptic('light');
        onPress();
      }}
      disabled={isDisabled}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.text} />
      ) : (
        <>
          {icon ? <AppIcon name={icon} size={16} color={colors.text} strokeWidth={2} /> : null}
          <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: 11,
    borderRadius: DesignTokens.borderRadius.md,
  },
  label: {
    ...SettingsTypography.actionText,
  },
});
