import React from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, borderRadius } from '../../theme';

export type GlassVariant = 'primary' | 'secondary' | 'elevated' | 'composer' | 'dialog';

export interface GlassSurfaceProps {
  children: React.ReactNode;
  variant?: GlassVariant;
  style?: StyleProp<ViewStyle>;
  noBorder?: boolean;
}

/**
 * Reusable Adaptive Glassmorphism container.
 *
 * Uses layered translucent RGBA surfaces, hairline glass borders, and soft
 * shadows/elevation from `useTheme()` without introducing native blur dependencies.
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  variant = 'primary',
  style,
  noBorder = false,
}) => {
  const theme = useTheme();

  const getVariantStyle = (): ViewStyle => {
    switch (variant) {
      case 'secondary':
        return {
          backgroundColor: theme.glassBgSecondary,
          borderColor: theme.glassBorder,
          borderRadius: borderRadius.lg,
        };
      case 'elevated':
        return {
          backgroundColor: theme.glassBgElevated,
          borderColor: theme.glassBorder,
          borderRadius: 20,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.24 : 0.06,
          shadowRadius: 16,
          elevation: 3,
        };
      case 'composer':
        return {
          backgroundColor: theme.glassBgElevated,
          borderColor: theme.glassBorder,
          borderRadius: borderRadius.xl,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.28 : 0.06,
          shadowRadius: 18,
          elevation: 4,
        };
      case 'dialog':
        return {
          backgroundColor: theme.glassBgElevated,
          borderColor: theme.glassBorder,
          borderRadius: borderRadius.xl,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: theme.isDark ? 0.36 : 0.10,
          shadowRadius: 24,
          elevation: 6,
        };
      case 'primary':
      default:
        return {
          backgroundColor: theme.glassBg,
          borderColor: theme.glassBorder,
          borderRadius: 20,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.20 : 0.04,
          shadowRadius: 14,
          elevation: 2,
        };
    }
  };

  return (
    <View
      style={[
        styles.base,
        getVariantStyle(),
        noBorder && styles.noBorder,
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  noBorder: {
    borderWidth: 0,
  },
});
