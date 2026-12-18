import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../shared/theme';
import { AppIcon } from '../../components/AppIcon';
import { useAppUpdate } from '../../../features/settings/hooks/useAppUpdate';
import {
  formatBytes,
  formatSpeed,
  normalizeVersion,
  type LatestRelease,
} from '../../../engine/updates/releaseUtils';
import { formatVersionForDisplay } from '../../../engine/updates/ReleaseUpdateService';
import type { ApkDownloadJob } from '../../../engine/updates/types';
import { SettingsRow, SettingsSection } from './SettingsList';
import {
  SettingsButton,
  SettingsPageLayout,
  SettingsProgressBar,
} from './components';
import { getSemanticToneColors, withAlpha } from './themeHelpers';

interface AppUpdateScreenProps {
  onBack: () => void;
}

const STATUS_LABELS: Record<ApkDownloadJob['status'], string> = {
  queued: 'Queued',
  downloading: 'Downloading in background',
  paused: 'Download paused',
  verifying: 'Verifying APK',
  completed: 'Ready to install',
  failed: 'Download failed',
  cancelled: 'Download cancelled',
};

export const AppUpdateScreen: React.FC<AppUpdateScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const {
    currentVersion,
    release,
    updateAvailable,
    checking,
    lastCheckedAt,
    error,
    notice,
    job,
    nativeBackgroundSupport,
    checkForUpdates,
    startDownload,
    retryDownload,
    cancelDownload,
    installDownload,
    discardDownload,
    openInstallPermissionSettings,
  } = useAppUpdate();

  const danger = getSemanticToneColors(theme, 'danger');
  const success = getSemanticToneColors(theme, 'secondary');

  // A completed/failed job may belong to an older release than the one GitHub
  // now advertises; surface that newer release instead of hiding it.
  const jobVersion = job ? normalizeVersion(job.version) : null;
  const jobMatchesLatest = Boolean(
    jobVersion && release && normalizeVersion(release.version) === jobVersion
  );
  const newerRelease = updateAvailable && release && !jobMatchesLatest ? release : null;

  const renderBanner = (
    tone: 'danger' | 'success' | 'neutral',
    icon: 'alert' | 'check-circle' | 'info',
    message: string
  ) => {
    const colors =
      tone === 'danger' ? danger : tone === 'success' ? success : getSemanticToneColors(theme, 'neutral');
    return (
      <View
        style={[
          styles.banner,
          { backgroundColor: colors.background, borderColor: withAlpha(colors.border, 0.5) },
        ]}
      >
        <AppIcon name={icon} size={18} color={colors.text} />
        <Text style={[styles.bannerText, { color: colors.text }]}>{message}</Text>
      </View>
    );
  };

  return (
    <SettingsPageLayout
      title="App Updates"
      subtitle="Download the signed release APK in the background"
      onBack={onBack}
    >
      <SettingsSection title="Installed version">
        <SettingsRow
          icon="info"
          title="K Voice"
          description="Private on-device AI assistant"
          value={formatVersionForDisplay(currentVersion)}
          last
        />
      </SettingsSection>

      {error ? renderBanner('danger', 'alert', error) : null}
      {notice ? renderBanner('success', 'check-circle', notice) : null}

      <SettingsSection title="Update status">
        {checking && !job ? (
          <View style={styles.checkingRow}>
            <ActivityIndicator size="small" color={theme.accentPrimary} />
            <Text style={[styles.checkingText, { color: theme.textSecondary }]}>
              Checking GitHub releases…
            </Text>
          </View>
        ) : (
          <>
            {newerRelease ? (
              <ReleaseCard
                release={newerRelease}
                headline={
                  job
                    ? `Version ${newerRelease.version} is available`
                    : `Version ${newerRelease.version} available`
                }
                hint={
                  job
                    ? `Downloading it replaces the downloaded v${job.version} APK.`
                    : undefined
                }
                onDownload={startDownload}
              />
            ) : null}

            {job ? (
              <DownloadJobCard
                job={job}
                onCancel={cancelDownload}
                onInstall={installDownload}
                onRetry={retryDownload}
                onDelete={discardDownload}
                onOpenPermissionSettings={openInstallPermissionSettings}
              />
            ) : null}

            {!job && !newerRelease ? (
              release ? (
                <View style={styles.upToDateBlock}>
                  <View
                    style={[
                      styles.releaseBadge,
                      { backgroundColor: withAlpha(theme.accentSecondary, 0.14) },
                    ]}
                  >
                    <AppIcon name="check-circle" size={18} color={theme.accentSecondary} />
                  </View>
                  <Text style={[styles.releaseTitle, { color: theme.textPrimary }]}>
                    You're on the latest version
                  </Text>
                  <Text style={[styles.releaseMeta, { color: theme.textSecondary }]}>
                    {release.name} · {formatVersionForDisplay(release.version)}
                    {release.publishedAt
                      ? ` · ${new Date(release.publishedAt).toLocaleDateString()}`
                      : ''}
                    {release.apk.sizeBytes > 0
                      ? ` · ${formatBytes(release.apk.sizeBytes)}`
                      : ''}
                  </Text>
                  {release.notes ? (
                    <Text style={[styles.releaseMeta, { color: theme.textSecondary, marginTop: DesignTokens.spacing.xs }]}>
                      {release.notes}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View style={styles.upToDateBlock}>
                  <AppIcon name="check-circle" size={20} color={lastCheckedAt ? theme.accentSecondary : theme.textMuted} />
                  <Text style={[styles.releaseTitle, { color: theme.textPrimary }]}>
                    {lastCheckedAt ? "You're up to date" : 'Check for updates'}
                  </Text>
                  <Text style={[styles.releaseMeta, { color: theme.textSecondary }]}>
                    {lastCheckedAt
                      ? `Updated as of ${new Date(lastCheckedAt).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}`
                      : 'Check GitHub Releases for a newer signed APK.'}
                  </Text>
                </View>
              )
            ) : null}
          </>
        )}

        {!job ? (
          <View style={styles.checkAgainRow}>
            <SettingsButton
              label={checking ? 'Checking…' : 'Check for updates'}
              icon="refresh"
              variant="secondary"
              onPress={() => checkForUpdates(true)}
              disabled={checking}
              loading={checking}
              style={styles.secondaryAction}
            />
          </View>
        ) : null}
      </SettingsSection>

      <SettingsSection title="How updates work">
        <SettingsRow
          icon="shield"
          title="Signed release only"
          description="Only the published app-release.apk is downloaded; debug builds are ignored."
        />
        <SettingsRow
          icon="download"
          title="Download tracking"
          description={
            nativeBackgroundSupport
              ? 'Transfers keep running in the background and show real bytes, speed and status.'
              : 'This build uses a foreground download. Install the Android app build for background downloads.'
          }
        />
        <SettingsRow
          icon="check-circle"
          title="Verified before install"
          description="Size and APK container are checked before Android opens the installer."
          last
        />
      </SettingsSection>
    </SettingsPageLayout>
  );
};

interface ReleaseCardProps {
  release: LatestRelease;
  headline: string;
  hint?: string;
  onDownload: () => void;
}

const ReleaseCard: React.FC<ReleaseCardProps> = ({ release, headline, hint, onDownload }) => {
  const theme = useTheme();

  return (
    <View style={styles.releaseBlock}>
      <View style={styles.releaseHeader}>
        <View style={[styles.releaseBadge, { backgroundColor: theme.activeTabBg }]}>
          <AppIcon name="download" size={18} color={theme.accentPrimary} />
        </View>
        <View style={styles.releaseHeaderText}>
          <Text style={[styles.releaseTitle, { color: theme.textPrimary }]}>{headline}</Text>
          <Text style={[styles.releaseMeta, { color: theme.textSecondary }]}>
            {release.apk.name} · {formatBytes(release.apk.sizeBytes)}
            {release.publishedAt ? ` · ${formatDate(release.publishedAt)}` : ''}
          </Text>
        </View>
      </View>

      {hint ? (
        <Text style={[styles.releaseMeta, { color: theme.textSecondary }]}>{hint}</Text>
      ) : null}

      {release.notes ? (
        <Text style={[styles.notes, { color: theme.textSecondary }]} numberOfLines={8}>
          {release.notes}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <SettingsButton
          label="Download release APK"
          icon="download"
          onPress={onDownload}
          style={styles.primaryAction}
        />
      </View>
    </View>
  );
};

interface DownloadJobCardProps {
  job: ApkDownloadJob;
  onCancel: () => void;
  onInstall: () => void;
  onRetry: () => void;
  onDelete: () => void;
  onOpenPermissionSettings: () => void;
}

const DownloadJobCard: React.FC<DownloadJobCardProps> = ({
  job,
  onCancel,
  onInstall,
  onRetry,
  onDelete,
  onOpenPermissionSettings,
}) => {
  const theme = useTheme();
  const totalBytes = Math.max(job.totalBytes, job.sizeBytes, 0);
  const percentage =
    job.status === 'verifying' || job.status === 'completed'
      ? 100
      : totalBytes > 0
        ? Math.min(100, Math.floor((job.bytesDownloaded / totalBytes) * 100))
        : 0;

  const speedLabel = formatSpeed(job.speedBytesPerSecond);
  const sizeLabel =
    totalBytes > 0
      ? `${formatBytes(job.bytesDownloaded)} of ${formatBytes(totalBytes)}`
      : formatBytes(job.bytesDownloaded);

  const isActive =
    job.status === 'queued' ||
    job.status === 'downloading' ||
    job.status === 'paused' ||
    job.status === 'verifying';

  return (
    <View style={styles.jobBlock}>
      <View style={styles.jobHeader}>
        <View style={[styles.releaseBadge, { backgroundColor: theme.activeTabBg }]}>
          <AppIcon name="download" size={18} color={theme.accentPrimary} />
        </View>
        <View style={styles.releaseHeaderText}>
          <Text style={[styles.releaseTitle, { color: theme.textPrimary }]}>
            Version {job.version}
          </Text>
          <Text style={[styles.releaseMeta, { color: theme.textSecondary }]}>
            {STATUS_LABELS[job.status]}
          </Text>
        </View>
        <Text style={[styles.percentage, { color: theme.accentPrimary }]}>
          {job.status === 'completed' ? '100%' : `${percentage}%`}
        </Text>
      </View>

      <SettingsProgressBar
        progress={percentage}
        label={
          job.status === 'failed' || job.status === 'cancelled'
            ? undefined
            : `${sizeLabel}${speedLabel && job.status === 'downloading' ? ` · ${speedLabel}` : ''}`
        }
      />

      {job.error ? (
        <Text style={[styles.jobError, { color: theme.accentDanger }]}>{job.error}</Text>
      ) : null}

      {job.needsInstallPermission ? (
        <Text style={[styles.jobHint, { color: theme.textSecondary }]}>
          Android blocked the installer until this app is allowed to install unknown apps.
        </Text>
      ) : null}

      <View style={styles.jobActions}>
        {isActive ? (
          <SettingsButton
            label={job.status === 'verifying' ? 'Cancel verification' : 'Cancel download'}
            variant="secondary"
            onPress={onCancel}
            style={styles.jobButton}
          />
        ) : null}

        {job.status === 'completed' ? (
          <SettingsButton
            label="Install update"
            icon="check-circle"
            onPress={onInstall}
            style={styles.jobButton}
          />
        ) : null}

        {job.status === 'failed' || job.status === 'cancelled' ? (
          <>
            <SettingsButton
              label="Try again"
              icon="refresh"
              onPress={onRetry}
              style={styles.jobButton}
            />
            <SettingsButton
              label="Delete"
              variant="ghost"
              onPress={onDelete}
              style={styles.jobButton}
            />
          </>
        ) : null}

        {job.needsInstallPermission ? (
          <SettingsButton
            label="Open installer settings"
            variant="secondary"
            onPress={onOpenPermissionSettings}
            style={styles.jobButton}
          />
        ) : null}
      </View>
    </View>
  );
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.md,
  },
  bannerText: {
    ...SettingsTypography.rowSubtitle,
    flex: 1,
  },
  checkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: DesignTokens.spacing.md,
  },
  checkingText: {
    ...SettingsTypography.rowSubtitle,
  },
  releaseBlock: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.sm,
  },
  jobBlock: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.sm,
  },
  releaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  jobHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  releaseBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  releaseHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  releaseTitle: {
    ...SettingsTypography.rowTitle,
  },
  releaseMeta: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 2,
  },
  percentage: {
    ...SettingsTypography.rowValueActive,
  },
  notes: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    marginTop: DesignTokens.spacing.xs,
  },
  primaryAction: {
    flex: 1,
  },
  secondaryAction: {
    flex: 1,
  },
  upToDateBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    padding: DesignTokens.spacing.md,
  },
  checkAgainRow: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.md,
  },
  jobError: {
    ...SettingsTypography.rowSubtitle,
  },
  jobHint: {
    ...SettingsTypography.rowSubtitle,
  },
  jobActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.sm,
    marginTop: 4,
  },
  jobButton: {
    flexGrow: 1,
  },
});