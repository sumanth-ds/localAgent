import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../constants/DesignTokens';
import {
  calculatePercentage,
  formatDownloadBytes,
  formatDownloadSpeed,
  getDownloadStatusLabel,
} from '../../../../engine/downloads/downloadUtils';
import type { DownloadProgressView } from '../../../../engine/downloads/types';
import { SettingsProgressBar } from './SettingsProgressBar';

interface SettingsDownloadProgressProps {
  job: DownloadProgressView;
  /** Overrides the automatic status label, e.g. "English – Zipformer 20M". */
  label?: string;
  onPause?: () => void;
  onResume?: () => void;
  onCancel?: () => void;
  onRetry?: () => void;
  style?: ViewStyle;
}

/**
 * Single download-status presentation used by every settings page.
 *
 * Deliberately minimal: one accent color for the bar and actions, with all
 * secondary information in muted text, so progress rows match the rest of the
 * settings list instead of introducing per-state colors.
 */
export const SettingsDownloadProgress: React.FC<SettingsDownloadProgressProps> = ({
  job,
  label,
  onPause,
  onResume,
  onCancel,
  onRetry,
  style,
}) => {
  const theme = useTheme();
  const isVerifying = job.status === 'verifying';
  const verificationTotal = job.verificationTotalBytes ?? 0;
  const percentage = isVerifying
    ? calculatePercentage(job.verificationBytes ?? 0, verificationTotal)
    : calculatePercentage(job.bytesDownloaded, job.totalBytes);
  const statusLabel = label ?? getDownloadStatusLabel(job.status, { verificationProgress: percentage });
  const speedLabel = formatDownloadSpeed(job.speedBytesPerSecond);
  const isActive =
    job.status === 'queued' || job.status === 'downloading' || job.status === 'verifying';
  const isPaused = job.status === 'paused';
  const isFailed = job.status === 'failed';

  const showPause = Boolean(onPause) && isActive;
  const showResume = Boolean(onResume) && isPaused;
  const showRetry = Boolean(onRetry) && isFailed;
  const showCancel = Boolean(onCancel) && (isActive || isPaused || isFailed);

  return (
    <View style={[styles.container, style]}>
      <View style={styles.headerRow}>
        <Text style={[styles.statusLabel, { color: theme.textPrimary }]} numberOfLines={1}>
          {statusLabel}
        </Text>
        {job.totalBytes > 0 ? (
          <Text style={[styles.percentLabel, { color: theme.textMuted }]}>
            {`${Math.round(percentage)}%`}
          </Text>
        ) : null}
      </View>

      <SettingsProgressBar progress={percentage} />

      <View style={styles.metaRow}>
        <Text style={[styles.metaText, { color: theme.textMuted }]} numberOfLines={1}>
          {job.totalBytes > 0
            ? `${formatDownloadBytes(job.bytesDownloaded)} of ${formatDownloadBytes(job.totalBytes)}`
            : formatDownloadBytes(job.bytesDownloaded)}
          {speedLabel ? ` · ${speedLabel}` : ''}
        </Text>

        <View style={styles.actionRow}>
          {showPause ? <ActionLink label="Pause" onPress={onPause!} /> : null}
          {showResume ? <ActionLink label="Resume" onPress={onResume!} /> : null}
          {showRetry ? <ActionLink label="Retry" onPress={onRetry!} /> : null}
          {showCancel ? (
            <ActionLink label={isFailed ? 'Dismiss' : 'Cancel'} onPress={onCancel!} />
          ) : null}
        </View>
      </View>

      {job.error ? (
        <Text style={[styles.errorText, { color: theme.textMuted }]} numberOfLines={3}>
          {job.error}
        </Text>
      ) : null}
    </View>
  );
};

const ActionLink: React.FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.7}
    >
      <Text style={[styles.actionText, { color: theme.accentPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusLabel: {
    ...SettingsTypography.rowSubtitle,
    flex: 1,
  },
  percentLabel: {
    ...SettingsTypography.rowSubtitle,
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaText: {
    ...SettingsTypography.rowSubtitle,
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.md,
  },
  actionText: {
    ...SettingsTypography.actionText,
    fontSize: 12,
  },
  errorText: {
    ...SettingsTypography.rowSubtitle,
  },
});
