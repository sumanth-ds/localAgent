import React from 'react';
import { View, StyleSheet, ViewStyle, TouchableOpacity } from 'react-native';
import { useTheme, borderRadius, spacing } from '../../theme';
import { triggerHaptic } from '../../utils/haptics';

export interface CardProps {
  children: React.ReactNode;
  variant?: 'surface' | 'elevated' | 'outlined' | 'glass';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  style?: ViewStyle;
  onPress?: () => void;
  activeOpacity?: number;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'none';
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'surface',
  padding = 'md',
  style,
  onPress,
  activeOpacity = 0.7,
  accessibilityLabel,
  accessibilityRole = 'button',
}) => {
  const theme = useTheme();

  const getBackgroundColor = () => {
    switch (variant) {
      case 'glass':
        return theme.glassBg;
      case 'elevated':
        return theme.glassBgElevated;
      case 'outlined':
        return 'transparent';
      case 'surface':
      default:
        return theme.card;
    }
  };

  const getBorderColor = () => {
    switch (variant) {
      case 'glass':
      case 'elevated':
      case 'outlined':
      case 'surface':
        return theme.glassBorder;
      default:
        return 'transparent';
    }
  };

  const getPadding = () => {
    switch (padding) {
      case 'none':
        return 0;
      case 'sm':
        return spacing.sm;
      case 'lg':
        return spacing.lg;
      case 'md':
      default:
        return spacing.md;
    }
  };

  const cardStyle: ViewStyle = {
    backgroundColor: getBackgroundColor(),
    borderColor: getBorderColor(),
    borderWidth: 1,
    borderRadius: variant === 'glass' || variant === 'elevated' ? 20 : borderRadius.lg,
    padding: getPadding(),
    ...(variant === 'glass' || variant === 'elevated'
      ? {
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.22 : 0.04,
          shadowRadius: 14,
          elevation: 2,
        }
      : {}),
  };

  if (onPress) {
    return (
      <TouchableOpacity
        style={[styles.base, cardStyle, style]}
        onPress={() => {
          triggerHaptic('light');
          onPress();
        }}
        activeOpacity={activeOpacity}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={[styles.base, cardStyle, style]}>{children}</View>;
};

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
});
