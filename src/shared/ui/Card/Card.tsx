import React from 'react';
import { View, StyleSheet, ViewStyle, TouchableOpacity } from 'react-native';
import { useTheme, borderRadius, spacing } from '../../theme';

export interface CardProps {
  children: React.ReactNode;
  variant?: 'surface' | 'elevated' | 'outlined';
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
      case 'elevated':
        return theme.surfaceElevated;
      case 'outlined':
        return 'transparent';
      case 'surface':
      default:
        return theme.card;
    }
  };

  const getBorderColor = () => {
    switch (variant) {
      case 'outlined':
      case 'surface':
        return theme.cardBorder;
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
    borderWidth: variant === 'outlined' || variant === 'surface' ? 1 : 0,
    borderRadius: borderRadius.lg,
    padding: getPadding(),
  };

  if (onPress) {
    return (
      <TouchableOpacity
        style={[styles.base, cardStyle, style]}
        onPress={onPress}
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
