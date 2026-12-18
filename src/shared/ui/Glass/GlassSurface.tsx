import React, { type ComponentProps } from 'react';
import { Platform, View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme, borderRadius, DesignTokens } from '../../theme';
import { useGlassBackdrop } from './GlassBackdropContext';

export type GlassVariant = 'primary' | 'secondary' | 'elevated' | 'composer' | 'dialog';

export interface GlassSurfaceProps {
  children: React.ReactNode;
  variant?: GlassVariant;
  style?: StyleProp<ViewStyle>;
  noBorder?: boolean;
  noSpecular?: boolean;
  /**
   * Enables native BlurView on small surfaces (tab bar, floating headers, composer).
   * On Android, reads `blurTarget` from props or `GlassBackdropProvider`; otherwise
   * falls back cleanly to the translucent glass surface with specular highlight.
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
  noSpecular = false,
  useNativeBlur = false,
  blurIntensity,
  blurTarget,
}) => {
  const theme = useTheme();
  const contextBlurTarget = useGlassBackdrop();
  const resolvedBlurTarget = blurTarget ?? contextBlurTarget;

  const resolvedIntensity =
    blurIntensity ??
    (variant === 'elevated' || variant === 'dialog' || variant === 'composer'
      ? DesignTokens.blur.elevated
      : variant === 'secondary'
        ? DesignTokens.blur.subtle
        : DesignTokens.blur.surface);

  const getTintColor = (): string => {
    switch (variant) {
      case 'secondary':
        return theme.glassTintSecondary;
      case 'elevated':
      case 'composer':
      case 'dialog':
        return theme.glassTintElevated;
      case 'primary':
      default:
        return theme.glassTint;
    }
  };

  const getVariantStyle = (): ViewStyle => {
    switch (variant) {
      case 'secondary':
        return {
          borderColor: theme.glassBorder,
          borderRadius: borderRadius.lg,
        };
      case 'elevated':
        return {
          borderColor: theme.glassBorderStrong,
          borderRadius: 20,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.24 : 0.06,
          shadowRadius: 16,
          elevation: DesignTokens.elevation.card,
        };
      case 'composer':
        return {
          borderColor: theme.glassBorderStrong,
          borderRadius: borderRadius.xl,
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.28 : 0.06,
          shadowRadius: 18,
          elevation: 4,
        };
      case 'dialog':
        return {
          borderColor: theme.glassBorderStrong,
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
    useNativeBlur && (Platform.OS === 'ios' || Boolean(resolvedBlurTarget));
  const tintColor = getTintColor();

  return (
    <View
      style={[
        styles.base,
        getVariantStyle(),
        !canRenderNativeBlur && { backgroundColor: tintColor },
        noBorder && styles.noBorder,
        style,
      ]}
    >
      {canRenderNativeBlur ? (
        <>
          <BlurView
            intensity={resolvedIntensity}
            tint={theme.isDark ? 'dark' : 'light'}
            blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
            blurTarget={Platform.OS === 'android' ? resolvedBlurTarget : undefined}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: tintColor }]}
          />
        </>
      ) : null}
      {!noSpecular ? (
        <View
          pointerEvents="none"
          style={[styles.specularRim, { backgroundColor: theme.glassHighlight }]}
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
  specularRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    zIndex: 1,
  },
});
