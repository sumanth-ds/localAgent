import * as FileSystem from 'expo-file-system/legacy';
import { AppState, type AppStateStatus } from 'react-native';
import NativeApkUpdater from '../../../modules/expo-apk-updater/src';
import { useApkUpdateStore } from '../../state/useApkUpdateStore';
import { getCurrentAppVersion } from './ReleaseUpdateService';
import {
  buildApkFileName,
  formatBytes,
  isNewerVersion,
  isTerminalDownloadState,
  mapNativeStatus,
} from './releaseUtils';
import type { ApkDownloadJob, ApkInstallOutcome } from './types';
import { Logger } from '../diagnostics/Logger';

const JOB_DIRECTORY = `${FileSystem.documentDirectory ?? ''}apk-updates/`;
const JOB_FILE = `${JOB_DIRECTORY}job.json`;
const POLL_INTERVAL_MS = 750;

export interface StartApkDownloadInput {
  version: string;
  apkName: string;
  downloadUrl: string;
  sizeBytes: number;
}

interface VerificationResult {
  ok: boolean;
  sizeBytes: number;
  error?: string;
}

/**
 * Single owner of the release APK download lifecycle.
 *
 * - Android builds route the transfer through the system DownloadManager, so it
 *   keeps running in the background and survives the app being closed.
 * - Job metadata is written to disk and re-queried on launch, so status and
 *   progress are never lost when the user navigates away or restarts the app.
 * - Non-Android/dev environments fall back to a foreground DownloadResumable.
 */
class ApkDownloadManagerImpl {
  private hydrated = false;
  private hydratePromise: Promise<void> | null = null;
  private starting = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollInFlight = false;
  private appStateSubscription: { remove: () => void } | null = null;
  private fallbackTask: FileSystem.DownloadResumable | null = null;
  private lastSampleAt = 0;
  private lastSampleBytes = 0;

  isNativeSupported(): boolean {
    return Boolean(NativeApkUpdater != null);
  }

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    if (this.hydratePromise) return this.hydratePromise;

    this.hydratePromise = (async () => {
      this.ensureAppStateListener();
      try {
        const info = await FileSystem.getInfoAsync(JOB_FILE);
        if (!info.exists) return;
        const raw = await FileSystem.readAsStringAsync(JOB_FILE);
        const job = JSON.parse(raw) as ApkDownloadJob;
        if (!job || typeof job.version !== 'string') return;

        // The update was installed: drop the stale job and its APK.
        if (
          job.status === 'completed' &&
          !isNewerVersion(job.version, getCurrentAppVersion())
        ) {
          await this.cleanupInstalledJob(job);
          return;
        }

        if (!isTerminalDownloadState(job.status)) {
          job.status = job.downloadId !== null ? 'downloading' : 'paused';
        }
        useApkUpdateStore.getState().setJob(job);

        if (!isTerminalDownloadState(job.status)) {
          await this.refresh();
        }
      } catch (error) {
        console.warn('[ApkUpdater] Could not restore the saved download:', error);
      } finally {
        this.hydrated = true;
      }
    })().finally(() => {
      this.hydratePromise = null;
    });

    return this.hydratePromise;
  }

  async start(input: StartApkDownloadInput): Promise<void> {
    if (this.starting) return;
    this.starting = true;

    try {
      await this.hydrate();
      const previous = useApkUpdateStore.getState().job;
      await this.cancelActiveTransfer();

      // Replacing an older download should not leave its APK behind.
      if (previous?.localUri) {
        await FileSystem.deleteAsync(previous.localUri, { idempotent: true }).catch((err: unknown) => {
          Logger.debug('ApkDownloadManager', 'deleteAsync previous localUri threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }

      const version = input.version.trim();
      const fileName = buildApkFileName(version);
      const now = Date.now();
      const baseJob: ApkDownloadJob = {
        id: version,
        version,
        apkName: fileName,
        downloadUrl: input.downloadUrl,
        sizeBytes: Math.max(0, input.sizeBytes || 0),
        downloadId: null,
        status: 'downloading',
        bytesDownloaded: 0,
        totalBytes: Math.max(0, input.sizeBytes || 0),
        speedBytesPerSecond: 0,
        startedAt: now,
        updatedAt: now,
      };

      this.lastSampleAt = now;
      this.lastSampleBytes = 0;

      if (this.isNativeSupported() && NativeApkUpdater) {
        try {
          const downloadId = await NativeApkUpdater.enqueue(
            input.downloadUrl,
            fileName,
            `K Voice ${version}`,
            'Downloading app update in the background…'
          );
          const job: ApkDownloadJob = { ...baseJob, downloadId, apkName: fileName };
          useApkUpdateStore.getState().setJob(job);
          await this.persist(job);
          this.startPolling();
          return;
        } catch (error) {
          console.warn('[ApkUpdater] System downloader unavailable, using foreground fallback:', error);
        }
      }

      useApkUpdateStore.getState().setJob(baseJob);
      await this.persist(baseJob);
      await this.runFallbackDownload(baseJob);
    } finally {
      this.starting = false;
    }
  }

  /** Re-queries the native downloader; call on mount and when the app resumes. */
  async refresh(): Promise<void> {
    const job = useApkUpdateStore.getState().job;
    if (!job) return;

    // The user may have granted "Install unknown apps" while backgrounded.
    this.syncInstallPermission();

    // If the downloaded APK was installed while the app was backgrounded, clean it up.
    if (
      job.status === 'completed' &&
      !isNewerVersion(job.version, getCurrentAppVersion())
    ) {
      await this.cleanupInstalledJob(job);
      return;
    }

    if (isTerminalDownloadState(job.status)) return;

    if (job.downloadId !== null && this.isNativeSupported() && NativeApkUpdater) {
      await this.pollNative(job);
      return;
    }

    if (job.status === 'downloading' && job.downloadId === null && !this.fallbackTask) {
      this.patch({
        status: 'paused',
        error: 'The download was interrupted. Start it again to continue.',
      });
      await this.persistCurrent();
    }
  }

  async cancel(): Promise<void> {
    const job = useApkUpdateStore.getState().job;
    if (!job) return;

    await this.cancelActiveTransfer();
    this.patch({ status: 'cancelled', speedBytesPerSecond: 0, error: undefined });
    await this.persistCurrent();
  }

  /** Removes the saved job and any partially downloaded APK. */
  async discard(): Promise<void> {
    await this.cancelActiveTransfer();
    this.stopPolling();

    try {
      const job = useApkUpdateStore.getState().job;
      if (job?.localUri) {
        await FileSystem.deleteAsync(job.localUri, { idempotent: true });
      } else if (job && job.downloadId === null && job.apkName) {
        // Foreground fallback may have failed before recording a local URI.
        await FileSystem.deleteAsync(`${JOB_DIRECTORY}${job.apkName}`, { idempotent: true });
      }
      await FileSystem.deleteAsync(JOB_FILE, { idempotent: true });
    } catch (error) {
      console.warn('[ApkUpdater] Could not clear the update download:', error);
    }

    useApkUpdateStore.getState().clearJob();
  }

  async install(): Promise<ApkInstallOutcome> {
    const job = useApkUpdateStore.getState().job;
    if (!job) return 'not_ready';
    if (job.status !== 'completed') return 'not_ready';

    if (job.downloadId !== null && this.isNativeSupported() && NativeApkUpdater) {
      try {
        const result = await NativeApkUpdater.install(job.downloadId);
        if (result === 'permission_required') {
          this.patch({ needsInstallPermission: true });
        } else if (result === 'launched') {
          this.patch({ needsInstallPermission: false });
        }
        return result;
      } catch (error) {
        console.warn('[ApkUpdater] Install intent failed:', error);
        return 'failed';
      }
    }

    return 'unsupported';
  }

  async openInstallPermissionSettings(): Promise<boolean> {
    try {
      return Boolean(await NativeApkUpdater?.openInstallPermissionSettings());
    } catch (e) {
      Logger.debug('ApkDownloadManager', 'openInstallPermissionSettings threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  // ─── Native polling ────────────────────────────────────────────────────────

  private startPolling(): void {
    this.stopPolling();
    this.pollTimer = setInterval(() => {
      void this.refresh();
    }, POLL_INTERVAL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async pollNative(job: ApkDownloadJob): Promise<void> {
    if (this.pollInFlight || job.downloadId === null || !NativeApkUpdater) return;
    this.pollInFlight = true;

    try {
      const snapshot = await NativeApkUpdater.query(job.downloadId);
      const mappedStatus = mapNativeStatus(snapshot.status);

      if (mappedStatus === 'completed') {
        this.stopPolling();
        await this.finishNativeDownload(job, snapshot.localUri, snapshot.totalBytes);
        return;
      }

      if (mappedStatus === 'failed') {
        this.stopPolling();
        this.patch({
          status: 'failed',
          speedBytesPerSecond: 0,
          error: snapshot.reason || 'The update download failed. Try again.',
        });
        await this.persistCurrent();
        return;
      }

      const now = Date.now();
      const bytesDownloaded = Math.max(0, snapshot.bytesDownloaded || 0);
      const totalBytes =
        snapshot.totalBytes > 0 ? snapshot.totalBytes : Math.max(job.totalBytes, job.sizeBytes);
      const speed = this.computeSpeed(bytesDownloaded, now);

      this.patch({
        status: mappedStatus === 'paused' ? 'paused' : 'downloading',
        bytesDownloaded,
        totalBytes,
        speedBytesPerSecond: speed,
        error: undefined,
      });
    } catch (error) {
      console.warn('[ApkUpdater] Could not query the system downloader:', error);
    } finally {
      this.pollInFlight = false;
    }
  }

  private async finishNativeDownload(
    job: ApkDownloadJob,
    localUri: string | null,
    reportedTotal: number
  ): Promise<void> {
    const resolvedUri = localUri || job.localUri;
    if (!resolvedUri) {
      this.patch({
        status: 'failed',
        speedBytesPerSecond: 0,
        error: 'The downloaded APK could not be found on this device.',
      });
      await this.persistCurrent();
      return;
    }

    this.patch({
      status: 'verifying',
      bytesDownloaded: Math.max(job.bytesDownloaded, reportedTotal > 0 ? reportedTotal : 0),
      totalBytes: reportedTotal > 0 ? reportedTotal : job.totalBytes,
      speedBytesPerSecond: 0,
      localUri: resolvedUri,
    });
    await this.persistCurrent();

    const verification = await this.verifyApk(
      Math.max(reportedTotal, job.totalBytes, job.sizeBytes),
      resolvedUri
    );
    if (!verification.ok) {
      this.patch({
        status: 'failed',
        error: verification.error || 'The downloaded APK is not valid. Try downloading again.',
      });
      await this.persistCurrent();
      return;
    }

    this.patch({
      status: 'completed',
      bytesDownloaded: verification.sizeBytes,
      totalBytes: verification.sizeBytes,
      speedBytesPerSecond: 0,
      localUri: resolvedUri,
      error: undefined,
      needsInstallPermission: false,
    });
    await this.persistCurrent();
  }

  // ─── Foreground fallback (dev / unsupported platforms) ─────────────────────

  private async runFallbackDownload(job: ApkDownloadJob): Promise<void> {
    try {
      await FileSystem.makeDirectoryAsync(JOB_DIRECTORY, { intermediates: true });
      const target = `${JOB_DIRECTORY}${job.apkName}`;
      await FileSystem.deleteAsync(target, { idempotent: true });

      const task = FileSystem.createDownloadResumable(job.downloadUrl, target, {}, (progress) => {
        const now = Date.now();
        const bytes = Math.max(0, progress.totalBytesWritten || 0);
        const total =
          progress.totalBytesExpectedToWrite > 0
            ? progress.totalBytesExpectedToWrite
            : Math.max(job.sizeBytes, 0);
        this.patch({
          status: 'downloading',
          bytesDownloaded: bytes,
          totalBytes: total,
          speedBytesPerSecond: this.computeSpeed(bytes, now),
        });
      });

      this.fallbackTask = task;
      const result = await task.downloadAsync();
      this.fallbackTask = null;

      if (useApkUpdateStore.getState().job?.status === 'cancelled') return;

      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`The update server responded with HTTP ${result?.status ?? 'no response'}.`);
      }

      this.patch({ status: 'verifying', speedBytesPerSecond: 0, localUri: result.uri });
      await this.persistCurrent();

      const verification = await this.verifyApk(
        Math.max(job.totalBytes, job.sizeBytes),
        result.uri
      );
      if (!verification.ok) {
        this.patch({
          status: 'failed',
          error: verification.error || 'The downloaded APK is not valid. Try downloading again.',
        });
        await this.persistCurrent();
        return;
      }

      this.patch({
        status: 'completed',
        bytesDownloaded: verification.sizeBytes,
        totalBytes: verification.sizeBytes,
        localUri: result.uri,
        error: undefined,
      });
      await this.persistCurrent();
    } catch (error) {
      this.fallbackTask = null;
      if (useApkUpdateStore.getState().job?.status === 'cancelled') return;
      const message = (error as Error)?.message || 'The update download failed. Try again.';
      this.patch({ status: 'failed', speedBytesPerSecond: 0, error: message });
      await this.persistCurrent();
    }
  }

  // ─── Shared helpers ────────────────────────────────────────────────────────

  private computeSpeed(bytesDownloaded: number, now: number): number {
    if (this.lastSampleAt <= 0) {
      this.lastSampleAt = now;
      this.lastSampleBytes = bytesDownloaded;
      return 0;
    }

    const elapsedMs = now - this.lastSampleAt;
    if (elapsedMs < 500) return useApkUpdateStore.getState().job?.speedBytesPerSecond ?? 0;

    const delta = bytesDownloaded - this.lastSampleBytes;
    this.lastSampleAt = now;
    this.lastSampleBytes = bytesDownloaded;
    if (delta <= 0) return 0;
    return Math.round((delta / elapsedMs) * 1000);
  }

  private async verifyApk(expectedBytes: number, localUri: string): Promise<VerificationResult> {
    try {
      const info = await FileSystem.getInfoAsync(localUri);
      if (!info.exists || info.isDirectory) {
        return { ok: false, sizeBytes: 0, error: 'The downloaded APK could not be found.' };
      }

      const sizeBytes = typeof info.size === 'number' ? info.size : 0;
      if (sizeBytes <= 0) {
        return { ok: false, sizeBytes: 0, error: 'The downloaded APK is empty.' };
      }

      const expected = Math.max(0, expectedBytes);
      if (expected > 0 && Math.abs(sizeBytes - expected) > 1024) {
        return {
          ok: false,
          sizeBytes,
          error: `The APK size does not match the release (${formatBytes(sizeBytes)} of ${formatBytes(expected)}).`,
        };
      }

      // APKs are ZIP containers: every valid archive starts with "PK".
      try {
        const header = await FileSystem.readAsStringAsync(localUri, {
          encoding: FileSystem.EncodingType.Base64,
          position: 0,
          length: 4,
        });
        if (header && !header.startsWith('UEs')) {
          return {
            ok: false,
            sizeBytes,
            error: 'The downloaded file is not a valid APK package.',
          };
        }
      } catch (e) {
        Logger.debug('ApkDownloadManager', 'Header read threw during validation', {
          error: e instanceof Error ? e.message : String(e),
        });
        // Size validation above is still a useful guard if the header read fails.
      }

      return { ok: true, sizeBytes };
    } catch (error) {
      return {
        ok: false,
        sizeBytes: 0,
        error: (error as Error)?.message || 'The downloaded APK could not be verified.',
      };
    }
  }

  private patch(patch: Partial<ApkDownloadJob>): void {
    useApkUpdateStore.getState().patchJob(patch);
  }

  private async persist(job: ApkDownloadJob): Promise<void> {
    try {
      await FileSystem.makeDirectoryAsync(JOB_DIRECTORY, { intermediates: true });
      await FileSystem.writeAsStringAsync(JOB_FILE, JSON.stringify(job));
    } catch (error) {
      console.warn('[ApkUpdater] Could not persist the download state:', error);
    }
  }

  private async persistCurrent(): Promise<void> {
    const job = useApkUpdateStore.getState().job;
    if (job) await this.persist(job);
  }

  /** Clears the install-permission flag once Android reports it is granted. */
  private async syncInstallPermission(): Promise<void> {
    const job = useApkUpdateStore.getState().job;
    if (!job?.needsInstallPermission || !this.isNativeSupported() || !NativeApkUpdater) return;

    try {
      if (await NativeApkUpdater.canInstallPackages()) {
        this.patch({ needsInstallPermission: false });
        void this.persistCurrent();
      }
    } catch (e) {
      Logger.debug('ApkDownloadManager', 'canInstallPackages permission check threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      // Ignore: the permission query is best-effort.
    }
  }

  private async cleanupInstalledJob(job: ApkDownloadJob): Promise<void> {
    this.stopPolling();
    if (job.downloadId !== null && this.isNativeSupported() && NativeApkUpdater) {
      await NativeApkUpdater.cancel(job.downloadId).catch((err: unknown) => {
        Logger.debug('ApkDownloadManager', 'NativeApkUpdater.cancel threw during cleanup', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }
    if (job.localUri) {
      await FileSystem.deleteAsync(job.localUri, { idempotent: true }).catch((err: unknown) => {
        Logger.debug('ApkDownloadManager', 'deleteAsync localUri threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }
    await FileSystem.deleteAsync(JOB_FILE, { idempotent: true }).catch((err: unknown) => {
      Logger.debug('ApkDownloadManager', 'deleteAsync JOB_FILE threw', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
    useApkUpdateStore.getState().clearJob();
  }

  private async cancelActiveTransfer(): Promise<void> {
    const job = useApkUpdateStore.getState().job;
    if (job?.downloadId !== null && job?.downloadId !== undefined && NativeApkUpdater) {
      try {
        await NativeApkUpdater.cancel(job.downloadId);
      } catch (error) {
        console.warn('[ApkUpdater] Could not cancel the system download:', error);
      }
    }

    if (this.fallbackTask) {
      try {
        await this.fallbackTask.pauseAsync();
      } catch (e) {
        Logger.debug('ApkDownloadManager', 'fallbackTask pauseAsync threw on cancel', {
          error: e instanceof Error ? e.message : String(e),
        });
        // Ignore: the task may already be finished.
      }
      this.fallbackTask = null;
    }

    this.stopPolling();
  }

  private ensureAppStateListener(): void {
    if (this.appStateSubscription) return;
    this.appStateSubscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        void this.refresh();
      }
    });
  }
}

export const ApkDownloadManager = new ApkDownloadManagerImpl();