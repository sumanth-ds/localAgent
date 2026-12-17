import React, { useRef, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Switch,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  Platform,
  AccessibilityInfo,
} from 'react-native';
import { useTheme, FontFamily, FontSizes, FontWeights } from '../../shared/theme';
import { AppIcon } from './AppIcon';
import { useDeviceToggleStore, type DeviceToggle } from '../../state/useDeviceToggleStore';
import { DeviceToggleService } from '../../features/voice/services/DeviceToggleService';

export interface DeviceToggleCardProps {
  toggle?: DeviceToggle | null;
  onDismiss?: () => void;
}

export const DeviceToggleCard: React.FC<DeviceToggleCardProps> = ({
  toggle: propToggle,
  onDismiss,
}) => {
  const theme = useTheme();
  const storeToggle = useDeviceToggleStore((s) => s.activeToggle);
  const updateToggleState = useDeviceToggleStore((s) => s.updateToggleState);
  const syncFromHardware = useDeviceToggleStore((s) => s.syncFromHardware);
  const setToggleError = useDeviceToggleStore((s) => s.setToggleError);
  const clearToggle = useDeviceToggleStore((s) => s.clearToggle);

  const activeToggle = propToggle || storeToggle;
  const [isBusy, setIsBusy] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  // Fade and scale-in animation
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    const service = DeviceToggleService.getInstance();
    const unsubscribe = service.subscribeToHardwareChanges((id, enabled) => {
      syncFromHardware(id, enabled);
    });
    if (activeToggle?.id === 'torch') {
      void service.queryTorchState().then((hwEnabled) => {
        if (hwEnabled !== null) {
          syncFromHardware('torch', hwEnabled);
        }
      });
    }
    return unsubscribe;
  }, [activeToggle?.id, syncFromHardware]);

  useEffect(() => {
    if (activeToggle) {
      if (reduceMotion) {
        fadeAnim.setValue(1);
        scaleAnim.setValue(1);
        return;
      }
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          damping: 18,
          stiffness: 180,
          mass: 0.8,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      if (reduceMotion) {
        fadeAnim.setValue(0);
        scaleAnim.setValue(0.92);
        return;
      }
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 0.92,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [activeToggle, fadeAnim, scaleAnim, reduceMotion]);

  if (!activeToggle) return null;

  const handleToggle = async (newValue: boolean) => {
    if (isBusy) return;
    setIsBusy(true);
    setToggleError(activeToggle.id, null);

    try {
      const ok = await DeviceToggleService.getInstance().executeToggle(activeToggle.id, newValue);
      if (ok) {
        updateToggleState(newValue);
      } else {
        setToggleError(activeToggle.id, 'Hardware control is unavailable.');
      }
    } catch (err) {
      console.warn('[DeviceToggleCard] Toggle execution error:', err);
      setToggleError(
        activeToggle.id,
        err instanceof Error ? err.message : 'Could not update device state.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleClose = () => {
    if (onDismiss) {
      onDismiss();
    } else {
      clearToggle();
    }
  };

  const isEnabled = activeToggle.isEnabled;
  const activeColor = theme.accentWarning;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: theme.glassTintElevated,
          borderColor: theme.glassBorderStrong,
          shadowColor: theme.shadowColor,
          overflow: 'hidden',
          opacity: fadeAnim,
          transform: [{ scale: scaleAnim }],
        },
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: StyleSheet.hairlineWidth * 2,
          backgroundColor: theme.glassHighlight,
        }}
      />
      {/* Left Icon with glow indicator */}
      <View
        style={[
          styles.iconWrap,
          {
            backgroundColor: isEnabled
              ? 'rgba(245, 158, 11, 0.18)'
              : theme.isDark
                ? 'rgba(255, 255, 255, 0.08)'
                : 'rgba(0, 0, 0, 0.05)',
            borderColor: isEnabled ? activeColor : theme.border,
          },
        ]}
      >
        <AppIcon
          name={activeToggle.icon === 'wifi' ? 'wifi' : 'zap'}
          size={22}
          color={isEnabled ? activeColor : theme.textSecondary}
        />
      </View>

      {/* Center Title & Status */}
      <View style={styles.contentWrap}>
        <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
          {activeToggle.title}
        </Text>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isEnabled ? theme.accentSecondary : theme.textMuted },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: activeToggle.error ? theme.accentDanger : isEnabled ? theme.accentSecondary : theme.textMuted },
            ]}
            numberOfLines={1}
          >
            {activeToggle.error ? activeToggle.error : isEnabled ? 'ON' : 'OFF'}
          </Text>
        </View>
      </View>

      {/* Right: Switch and Dismiss */}
      <View style={styles.actionWrap}>
        {isBusy ? (
          <ActivityIndicator size="small" color={theme.accentPrimary} style={styles.loader} />
        ) : (
          <Switch
            value={isEnabled}
            onValueChange={handleToggle}
            thumbColor={
              Platform.OS === 'android'
                ? isEnabled
                  ? theme.accentPrimary
                  : theme.cardBorder
                : undefined
            }
            trackColor={{
              false: theme.border,
              true: theme.accentPrimary,
            }}
          />
        )}

        <TouchableOpacity
          onPress={handleClose}
          style={[
            styles.closeButton,
            { backgroundColor: theme.glassBgSecondary },
          ]}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss device toggle"
        >
          <AppIcon name="stop" size={12} color={theme.textMuted} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 340,
    width: '90%',
    elevation: 4,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    marginVertical: 10,
    alignSelf: 'center',
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  contentWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.semibold,
    letterSpacing: 0.2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.bold,
    letterSpacing: 0.8,
  },
  actionWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 8,
  },
  loader: {
    marginRight: 8,
  },
  closeButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
