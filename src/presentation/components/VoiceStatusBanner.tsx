import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, VoiceTypography, DesignTokens } from '../../shared/theme';
import { AppIcon } from './AppIcon';
import type { ConversationStatus } from '../../types/voice';

interface VoiceStatusBannerProps {
  status: ConversationStatus;
  onCancel?: () => void;
}

export const VoiceStatusBanner: React.FC<VoiceStatusBannerProps> = ({
  status,
  onCancel,
}) => {
  const theme = useTheme();

  if (status === 'IDLE') return null;

  const getStatusConfig = () => {
    switch (status) {
      case 'LISTENING':
        return {
          label: 'Listening...',
          color: theme.accentSecondary,
          bg: theme.isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(5, 150, 105, 0.10)',
        };
      case 'THINKING':
        return {
          label: 'Thinking...',
          color: theme.accentWarning,
          bg: theme.isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(217, 119, 6, 0.10)',
        };
      case 'SPEAKING':
        return {
          label: 'Speaking...',
          color: theme.accentPrimary,
          bg: theme.isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(79, 70, 229, 0.10)',
        };
      case 'INTERRUPTED':
        return {
          label: 'Listening to you…',
          color: theme.accentSecondary,
          bg: theme.isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(5, 150, 105, 0.10)',
        };
      case 'EXECUTING_TOOL':
        return {
          label: 'Running tool...',
          color: theme.accentWarning,
          bg: theme.isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(217, 119, 6, 0.10)',
        };
      case 'ERROR':
        return {
          label: 'Error occurred',
          color: theme.accentDanger,
          bg: theme.isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(220, 38, 38, 0.10)',
        };
      default:
        return {
          label: 'Processing...',
          color: theme.textSecondary,
          bg: theme.surfaceElevated,
        };
    }
  };

  const cfg = getStatusConfig();

  return (
    <View
      style={[styles.container, { backgroundColor: cfg.bg, borderColor: cfg.color }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.leftRow}>
        <View style={[styles.pulseDot, { backgroundColor: cfg.color }]} />
        <Text style={[styles.statusText, { color: cfg.color }]}>{cfg.label}</Text>
      </View>

      {onCancel && (
        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={onCancel}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Cancel voice processing"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <AppIcon name="stop" size={14} color={cfg.color} />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm,
    marginHorizontal: DesignTokens.spacing.md,
    marginVertical: DesignTokens.spacing.xs,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: DesignTokens.spacing.sm,
  },
  statusText: {
    ...VoiceTypography.badgeText,
  },
  cancelBtn: {
    padding: 4,
    minWidth: 28,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
