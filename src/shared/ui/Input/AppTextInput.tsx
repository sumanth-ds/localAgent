import React from 'react';
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  TextInputProps,
  TouchableOpacity,
} from 'react-native';
import { useTheme, borderRadius, spacing } from '../../theme';
import { Typography } from '../../theme/typography';
import { AppIcon, type IconName } from '../Icon/AppIcon';

export interface AppTextInputProps extends TextInputProps {
  label?: string;
  error?: string;
  leftIcon?: IconName;
  onClear?: () => void;
  showClearButton?: boolean;
  containerStyle?: ViewStyle;
  inputStyle?: TextStyle;
}

export const AppTextInput: React.FC<AppTextInputProps> = ({
  label,
  error,
  leftIcon,
  onClear,
  showClearButton = false,
  containerStyle,
  inputStyle,
  value,
  placeholderTextColor,
  ...rest
}) => {
  const theme = useTheme();

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={[Typography.secondary, { color: theme.textSecondary, marginBottom: spacing.xs }]}>
          {label}
        </Text>
      ) : null}

      <View
        style={[
          styles.inputWrapper,
          {
            backgroundColor: theme.inputBg,
            borderColor: error ? theme.accentDanger : theme.inputBorder,
          },
        ]}
      >
        {leftIcon && (
          <View style={styles.leftIconContainer}>
            <AppIcon name={leftIcon} size={18} color={theme.textMuted} />
          </View>
        )}

        <TextInput
          style={[
            styles.textInput,
            Typography.body,
            { color: theme.textPrimary },
            leftIcon ? styles.textInputWithLeftIcon : undefined,
            inputStyle,
          ]}
          value={value}
          placeholderTextColor={placeholderTextColor || theme.textMuted}
          {...rest}
        />

        {showClearButton && Boolean(value) && onClear && (
          <TouchableOpacity
            onPress={onClear}
            style={styles.clearButton}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Clear text"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <AppIcon name="close" size={16} color={theme.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {error ? (
        <Text style={[Typography.caption, { color: theme.accentDanger, marginTop: spacing.xs }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 46,
    paddingHorizontal: spacing.sm,
  },
  leftIconContainer: {
    marginRight: spacing.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textInput: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  textInputWithLeftIcon: {
    paddingLeft: spacing.xs,
  },
  clearButton: {
    padding: spacing.xs,
  },
});
