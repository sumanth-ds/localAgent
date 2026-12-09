import React, { type ComponentProps } from 'react';
import { Platform, View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme, borderRadius, DesignTokens } from '../../theme';

export type GlassVariant = 'primary' | 'secondary' | 'elevated' | 'composer' | 'dialog';

export interface GlassSurfaceProps {
  children: React.ReactNode;
  variant?: GlassVariant;
  style?: StyleProp<ViewStyle>;
  noBorder?: boolean;
  /**
   * Enables native BlurView on small surfaces (tab bar, floating headers, composer).
   * On Android, pass `blurTarget` pointing to a `BlurTargetView` ref; otherwise
   * falls back cleanly to the translucent glass surface.
   */
  useNativeBlur?: boolean;
  blurIntensity?: number;
  blurTarget?: ComponentProps<typeof BlurView>['blurTarget'];
}

/**
 * Reusable Adaptive Glassmorphism container.
 *
 * Uses semantic RGBA surfaces, hairline glass borders, and soft elevation from
 * `useTheme()`, with optional `BlurView` (`dimezisBlurViewSdk31Plus` on Android)
 * for small floating surfaces.
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  variant = 'primary',
  style,
  noBorder = false,
  useNativeBlur = false,
  blurIntensity = DesignTokens.blur.surface,
  blurTarget,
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
          elevation: DesignTokens.elevation.card,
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
          shadowOpacity: theme.isDark ? 0.36 : 0.1,
          shadowRadius: 24,
          elevation: DesignTokens.elevation.floating,
        };
      case 'primary':
      default:
        return {
          backgroundColor: theme.glassBg,
          borderColor: theme.glassBorder,
          borderRadius: 20,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.2 : 0.04,
          shadowRadius: 14,
          elevation: DesignTokens.elevation.subtle,
        };
    }
  };

  const canRenderNativeBlur =
    useNativeBlur && (Platform.OS === 'ios' || Boolean(blurTarget));

  return (
    <View
      style={[
        styles.base,
        getVariantStyle(),
        noBorder && styles.noBorder,
        style,
      ]}
    >
      {canRenderNativeBlur ? (
        <BlurView
          intensity={blurIntensity}
          tint={theme.isDark ? 'dark' : 'light'}
          blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
          blurTarget={Platform.OS === 'android' ? blurTarget : undefined}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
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
