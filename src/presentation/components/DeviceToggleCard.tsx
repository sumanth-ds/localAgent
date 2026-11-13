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
  Linking,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme, FontFamily, FontSizes, FontWeights } from '../../shared/theme';
import { AppIcon } from './AppIcon';
import { useDeviceToggleStore, type DeviceToggle } from '../../state/useDeviceToggleStore';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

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
  const clearToggle = useDeviceToggleStore((s) => s.clearToggle);

  const activeToggle = propToggle || storeToggle;
  const [isBusy, setIsBusy] = useState(false);

  // Fade and scale-in animation
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    if (activeToggle) {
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
  }, [activeToggle, fadeAnim, scaleAnim]);

  if (!activeToggle) return null;

  const handleToggle = async (newValue: boolean) => {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    setIsBusy(true);
    // Optimistic store update
    updateToggleState(newValue);

    try {
      if (activeToggle.id === 'torch' || activeToggle.id === 'flashlight') {
        if (ExpoAgentTools) {
          await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify({ enabled: newValue }));
        }
      } else if (activeToggle.id === 'wifi') {
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'wifi' }));
          } catch {
            if (Platform.OS === 'android') {
              await Linking.sendIntent('android.settings.WIFI_SETTINGS');
            }
          }
        }
      } else if (activeToggle.id === 'bluetooth') {
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'bluetooth' }));
          } catch {
            if (Platform.OS === 'android') {
              await Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS');
            }
          }
        }
      }
    } catch (err) {
      console.warn('[DeviceToggleCard] Toggle execution error:', err);
      // Revert state on error
      updateToggleState(!newValue);
    } finally {
      setIsBusy(false);
    }
  };

  const handleClose = () => {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    if (onDismiss) {
      onDismiss();
    } else {
      clearToggle();
    }
  };

  const isEnabled = activeToggle.isEnabled;
  const activeColor = theme.accentWarning || '#F59E0B';

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: theme.border,
          shadowColor: theme.shadowColor,
          opacity: fadeAnim,
          transform: [{ scale: scaleAnim }],
        },
      ]}
    >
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
              { color: isEnabled ? theme.accentSecondary : theme.textMuted },
            ]}
          >
            {isEnabled ? 'ON' : 'OFF'}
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
            thumbColor={Platform.OS === 'android' ? (isEnabled ? theme.accentPrimary : '#E2E8F0') : undefined}
            trackColor={{
              false: theme.isDark ? '#334155' : '#CBD5E1',
              true: theme.accentPrimary,
            }}
          />
        )}

        <TouchableOpacity
          onPress={handleClose}
          style={[styles.closeButton, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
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
