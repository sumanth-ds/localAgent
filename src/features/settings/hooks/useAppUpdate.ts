import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApkDownloadManager } from '../../../engine/updates/ApkDownloadManager';
import {
  fetchLatestRelease,
  getCurrentAppVersion,
  UpdateCheckError,
} from '../../../engine/updates/ReleaseUpdateService';
import { isNewerVersion, type LatestRelease } from '../../../engine/updates/releaseUtils';
import type { ApkDownloadJob, ApkInstallOutcome } from '../../../engine/updates/types';
import { useApkUpdateStore } from '../../../state/useApkUpdateStore';

export interface AppUpdateState {
  currentVersion: string;
  release: LatestRelease | null;
  updateAvailable: boolean;
  checking: boolean;
  lastCheckedAt: number | null;
  error: string | null;
  notice: string | null;
  job: ApkDownloadJob | null;
  nativeBackgroundSupport: boolean;
  checkForUpdates: (force?: boolean) => Promise<void>;
  startDownload: () => Promise<void>;
  retryDownload: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  installDownload: () => Promise<void>;
  discardDownload: () => Promise<void>;
  openInstallPermissionSettings: () => Promise<void>;
}

export function useAppUpdate(): AppUpdateState {
  const job = useApkUpdateStore((state) => state.job);
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [checking, setChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const currentVersion = useMemo(() => getCurrentAppVersion(), []);
  const nativeBackgroundSupport = useMemo(() => ApkDownloadManager.isNativeSupported(), []);

  const checkForUpdates = useCallback(async (force = false) => {
    setChecking(true);
    setError(null);
    setNotice(null);
    try {
      const latest = await fetchLatestRelease({ force });
      setRelease(latest);
      setLastCheckedAt(Date.now());
    } catch (caught) {
      if (caught instanceof UpdateCheckError && (caught.code === 'not_found' || caught.code === 'no_apk')) {
        const checkedAt = Date.now();
        setRelease(null);
        setLastCheckedAt(checkedAt);
        const dateLabel = new Date(checkedAt).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
        setNotice(`You're up to date (v${currentVersion}). Last checked ${dateLabel}.`);
      } else {
        const message =
          caught instanceof UpdateCheckError
            ? caught.message
            : 'Could not check for updates right now. Try again later.';
        setError(message);
      }
    } finally {
      setChecking(false);
    }
  }, [currentVersion]);

  useEffect(() => {
    void ApkDownloadManager.hydrate();
    // Zero involuntary egress: do not query external network on mount; require explicit user initiation
  }, []);

  const startDownload = useCallback(async () => {
    if (!release) {
      setError('Check for updates before downloading the release APK.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await ApkDownloadManager.start({
        version: release.version,
        apkName: release.apk.name,
        downloadUrl: release.apk.url,
        sizeBytes: release.apk.sizeBytes,
      });
    } catch (caught) {
      setError((caught as Error)?.message || 'The update download could not be started.');
    }
  }, [release]);

  /**
   * Retries using the job that is already on disk, so a failed download can be
   * restarted even if the release check itself is currently failing.
   */
  const retryDownload = useCallback(async () => {
    const current = useApkUpdateStore.getState().job;
    if (!current?.downloadUrl) {
      await startDownload();
      return;
    }

    setError(null);
    setNotice(null);
    try {
      await ApkDownloadManager.start({
        version: current.version,
        apkName: current.apkName,
        downloadUrl: current.downloadUrl,
        sizeBytes: current.sizeBytes,
      });
    } catch (caught) {
      setError((caught as Error)?.message || 'The update download could not be restarted.');
    }
  }, [startDownload]);

  const cancelDownload = useCallback(async () => {
    setNotice('Download cancelled.');
    await ApkDownloadManager.cancel();
  }, []);

  const installDownload = useCallback(async () => {
    setError(null);
    setNotice(null);
    const outcome: ApkInstallOutcome = await ApkDownloadManager.install();

    switch (outcome) {
      case 'launched':
        setNotice('Android installer opened. Follow the prompts to finish updating.');
        break;
      case 'permission_required':
        setNotice(
          'Allow “Install unknown apps” for K Voice, then tap Install again to continue.'
        );
        break;
      case 'not_ready':
        setError('The APK is not ready yet. Wait for the download to finish.');
        break;
      case 'missing':
        await ApkDownloadManager.discard();
        setError('The downloaded APK is no longer on this device. Download it again.');
        break;
      case 'unsupported':
        setError('Installing an update requires the Android app build.');
        break;
      case 'not_found':
      case 'failed':
      default:
        setError('Android could not open the installer. Download the update again and retry.');
        break;
    }
  }, []);

  const discardDownload = useCallback(async () => {
    setError(null);
    setNotice(null);
    await ApkDownloadManager.discard();
  }, []);

  const openInstallPermissionSettings = useCallback(async () => {
    const opened = await ApkDownloadManager.openInstallPermissionSettings();
    if (!opened) {
      setError('Open Android Settings → Apps → K Voice → Install unknown apps, then retry.');
    }
  }, []);

  return {
    currentVersion,
    release,
    updateAvailable: Boolean(release && isNewerVersion(release.version, currentVersion)),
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
  };
}