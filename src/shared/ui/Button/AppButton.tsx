import React from 'react';
import {
  Pressable,
  Text,
  ActivityIndicator,
  StyleSheet,
  ViewStyle,
  TextStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../theme';
import { Typography } from '../../theme/typography';
import { DesignTokens } from '../../theme/tokens';
import { triggerHaptic } from '../../utils/haptics';
import { AppIcon, type IconName } from '../Icon/AppIcon';

export interface AppButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'small' | 'medium' | 'large';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  accessibilityLabel?: string;
}

export const AppButton: React.FC<AppButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  size = 'medium',
  icon,
  loading = false,
  disabled = false,
  style,
  textStyle,
  accessibilityLabel,
}) => {
  const theme = useTheme();

  const getBackgroundColor = () => {
    if (disabled) return theme.isDark ? theme.glassBgSecondary : theme.border;
    switch (variant) {
      case 'primary':
        return theme.accentPrimary;
      case 'secondary':
        return theme.glassBg;
      case 'danger':
        return theme.isDark ? theme.dangerSoft : DesignTokens.colors.badge.dangerBgLight;
      case 'outline':
      case 'ghost':
        return 'transparent';
    }
  };

  const getBorderColor = () => {
    if (disabled) return 'transparent';
    switch (variant) {
      case 'secondary':
      case 'outline':
        return theme.glassBorder;
      case 'danger':
        return theme.accentDanger;
      default:
        return 'transparent';
    }
  };

  const getTextColor = () => {
    if (disabled) return theme.textMuted;
    switch (variant) {
      case 'primary':
        return theme.primaryActionText;
      case 'secondary':
        return theme.textPrimary;
      case 'outline':
        return theme.accentPrimary;
      case 'danger':
        return theme.accentDanger;
      case 'ghost':
        return theme.accentPrimary;
    }
  };

  const paddingVertical = size === 'small' ? 8 : size === 'large' ? 14 : 12;
  const paddingHorizontal = size === 'small' ? 14 : size === 'large' ? 20 : 16;
  const typographyStyle = size === 'small' ? Typography.buttonSmall : Typography.button;
  const pressScale = useSharedValue(1);
  const animatedScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <Pressable
      onPressIn={() => {
        if (!disabled && !loading) {
          pressScale.value = withSpring(0.96, { damping: 18, stiffness: 360 });
        }
      }}
      onPressOut={() => {
        pressScale.value = withSpring(1, { damping: 18, stiffness: 320 });
      }}
      onPress={() => {
        triggerHaptic('light');
        onPress();
      }}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Animated.View
        style={[
          styles.button,
          {
            backgroundColor: getBackgroundColor(),
            borderColor: getBorderColor(),
            borderWidth: variant === 'secondary' || variant === 'outline' || variant === 'danger' ? 1 : 0,
            paddingVertical,
            paddingHorizontal,
          },
          animatedScaleStyle,
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={getTextColor()} />
        ) : (
          <>
            {icon && (
              <AppIcon
                name={icon}
                size={size === 'small' ? 16 : 18}
                color={getTextColor()}
                strokeWidth={2}
              />
            )}
            <Text style={[typographyStyle, { color: getTextColor() }, textStyle]}>
              {title}
            </Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    gap: 8,
    minHeight: 48,
  },
});
