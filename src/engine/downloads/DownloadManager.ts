import * as FileSystem from 'expo-file-system/legacy';
import { AppState, type AppStateStatus } from 'react-native';
import NativeBackgroundDownloader from '../../../modules/expo-background-downloader/src';
import type { NativeDownloadSnapshot } from '../../../modules/expo-background-downloader/src';
import { useDownloadStore } from '../../state/useDownloadStore';
import {
  isDownloadActive,
  isDownloadTerminal,
  mapNativeStatus,
  normalizeDownloadStatus,
} from './downloadUtils';
import type { DownloadJob, DownloadRequest, DownloadStatus } from './types';
import { Logger } from '../diagnostics/Logger';

const JOBS_DIRECTORY = `${FileSystem.documentDirectory ?? ''}downloads/`;
const JOBS_FILE = `${JOBS_DIRECTORY}jobs.json`;
const POLL_INTERVAL_MS = 750;
const PERSIST_INTERVAL_MS = 1500;

interface PersistedJobsFile {
  version: number;
  savedAt: number;
  jobs: DownloadJob[];
}

function getJobPath(relativeDirectory: string, fileName: string): string {
  const root = FileSystem.documentDirectory ?? '';
  const directory = relativeDirectory.replace(/^\/+|\/+$/g, '');
  return `${root}${directory ? `${directory}/` : ''}${fileName}`;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;
}

function normalizeJob(raw: unknown): DownloadJob | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== 'string' || typeof item.url !== 'string') return null;

  const relativeDirectory =
    typeof item.relativeDirectory === 'string' ? item.relativeDirectory : '';
  const fileName = typeof item.fileName === 'string' ? item.fileName : '';
  const now = Date.now();

  return {
    id: item.id,
    kind: (item.kind as DownloadJob['kind']) || 'other',
    url: item.url,
    fileName,
    relativeDirectory,
    title: typeof item.title === 'string' ? item.title : fileName || 'Download',
    description: typeof item.description === 'string' ? item.description : undefined,
    status: normalizeDownloadStatus(item.status),
    bytesDownloaded: asNumber(item.bytesDownloaded),
    totalBytes: asNumber(item.totalBytes),
    expectedBytes: asNumber(item.expectedBytes) || undefined,
    requiresUnmetered: item.requiresUnmetered === true,
    speedBytesPerSecond: asNumber(item.speedBytesPerSecond),
    error: typeof item.error === 'string' ? item.error : undefined,
    localUri: typeof item.localUri === 'string' ? item.localUri : undefined,
    nativeId: typeof item.nativeId === 'string' ? item.nativeId : item.nativeId === null ? null : null,
    verificationBytes: asNumber(item.verificationBytes) || undefined,
    verificationTotalBytes: asNumber(item.verificationTotalBytes) || undefined,
    finalized: item.finalized === true,
    metadata:
      item.metadata && typeof item.metadata === 'object'
        ? (item.metadata as Record<string, unknown>)
        : undefined,
    createdAt: asNumber(item.createdAt, now),
    updatedAt: asNumber(item.updatedAt, now),
  };
}

/**
 * Single owner of all resumable, background-capable downloads.
 *
 * - Android routes transfers through a foreground service so they survive page
 *   navigation and the app being closed.
 * - Job metadata is persisted to disk and re-attached on launch, so progress is
 *   never lost when a settings screen unmounts.
 * - Other platforms/dev builds fall back to `DownloadResumable` with in-memory
 *   pause/resume support.
 */
class DownloadManagerImpl {
  private hydrated = false;
  private hydratePromise: Promise<void> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollInFlight = false;
  private appStateSubscription: { remove: () => void } | null = null;
  private fallbackTasks = new Map<string, FileSystem.DownloadResumable>();
  private fallbackResumeData = new Map<string, string>();
  private speedSamples = new Map<string, { at: number; bytes: number }>();
  private lastPersistAt = 0;
  private persistInFlight = false;

  isNativeSupported(): boolean {
    return Boolean(NativeBackgroundDownloader);
  }

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    if (this.hydratePromise) return this.hydratePromise;

    this.hydratePromise = (async () => {
      this.ensureAppStateListener();

      try {
        const info = await FileSystem.getInfoAsync(JOBS_FILE);
        if (info.exists) {
          const raw = await FileSystem.readAsStringAsync(JOBS_FILE);
          const parsed: unknown = JSON.parse(raw);
          const list = Array.isArray(parsed)
            ? parsed
            : Array.isArray((parsed as PersistedJobsFile | null)?.jobs)
            ? (parsed as PersistedJobsFile).jobs
            : [];
          const jobs: Record<string, DownloadJob> = {};
          for (const entry of list) {
            const job = normalizeJob(entry);
            if (job) jobs[job.id] = job;
          }
          useDownloadStore.getState().replaceJobs(jobs);
        }
      } catch (error) {
        console.warn('[DownloadManager] Could not restore saved downloads:', error);
      }

      await this.restoreActiveDownloads();
      this.ensurePolling();
      this.hydrated = true;
    })().finally(() => {
      this.hydratePromise = null;
    });

    return this.hydratePromise;
  }

  async start(request: DownloadRequest): Promise<DownloadJob> {
    await this.hydrate();

    const existing = this.getJob(request.id);
    if (existing) {
      if (isDownloadActive(existing.status)) return existing;
      if (existing.status === 'paused') {
        await this.resume(existing.id);
        return this.getJob(existing.id) ?? existing;
      }
    }

    const now = Date.now();
    const job: DownloadJob = {
      id: request.id,
      kind: request.kind,
      url: request.url,
      fileName: request.fileName,
      relativeDirectory: request.relativeDirectory,
      title: request.title,
      description: request.description,
      status: 'queued',
      bytesDownloaded: 0,
      totalBytes: Math.max(0, request.expectedBytes ?? 0),
      expectedBytes: request.expectedBytes,
      requiresUnmetered: request.requiresUnmetered,
      speedBytesPerSecond: 0,
      nativeId: null,
      metadata: request.metadata,
      createdAt: now,
      updatedAt: now,
    };

    useDownloadStore.getState().upsertJob(job);
    await this.persistNow();

    if (this.isNativeSupported() && NativeBackgroundDownloader) {
      try {
        if (typeof NativeBackgroundDownloader.enqueueWorkManager === 'function') {
          await NativeBackgroundDownloader.enqueueWorkManager(
            job.id,
            job.url,
            job.fileName,
            job.relativeDirectory,
            job.title,
            job.description ?? '',
            job.expectedBytes ?? job.totalBytes,
            Boolean(job.requiresUnmetered)
          );
        } else {
          await NativeBackgroundDownloader.enqueue(
            job.id,
            job.url,
            job.fileName,
            job.relativeDirectory,
            job.title,
            job.description ?? '',
            job.expectedBytes ?? job.totalBytes
          );
        }
        this.patch(job.id, { nativeId: job.id, status: 'downloading' });
        this.ensurePolling();
        return this.getJob(job.id) ?? job;
      } catch (error) {
        console.warn('[DownloadManager] Native downloader unavailable, using fallback:', error);
      }
    }

    void this.runFallback(job);
    return this.getJob(job.id) ?? job;
  }

  async pause(id: string): Promise<void> {
    await this.hydrate();
    const job = this.getJob(id);
    if (!job || !isDownloadActive(job.status)) return;

    if (job.nativeId && NativeBackgroundDownloader) {
      try {
        await NativeBackgroundDownloader.pause(id);
      } catch (error) {
        console.warn('[DownloadManager] Could not pause native download:', error);
      }
    } else {
      const task = this.fallbackTasks.get(id);
      if (task) {
        try {
          const state = await task.pauseAsync();
          if (state?.resumeData) this.fallbackResumeData.set(id, state.resumeData);
        } catch (error) {
          console.warn('[DownloadManager] Could not pause fallback download:', error);
        }
      }
    }

    this.patch(id, { status: 'paused', speedBytesPerSecond: 0 });
    this.stopPollingIfIdle();
    await this.persistNow();
  }

  async resume(id: string): Promise<void> {
    await this.hydrate();
    const job = this.getJob(id);
    if (!job || job.status === 'completed') return;

    if (job.nativeId && NativeBackgroundDownloader) {
      try {
        await NativeBackgroundDownloader.resume(id);
        this.patch(id, { status: 'downloading', error: undefined });
        this.ensurePolling();
      } catch (error) {
        this.patch(id, {
          status: 'failed',
          error: error instanceof Error ? error.message : 'Could not resume the download.',
        });
      }
      await this.persistNow();
      return;
    }

    this.patch(id, { status: 'downloading', error: undefined });
    const resumeData = this.fallbackResumeData.get(id);
    const task = this.fallbackTasks.get(id);
    if (task && resumeData) {
      void this.resumeFallback(job, resumeData);
    } else {
      void this.runFallback(job);
    }
    await this.persistNow();
  }

  async cancel(id: string): Promise<void> {
    await this.hydrate();
    const job = this.getJob(id);
    if (!job) return;

    this.fallbackResumeData.delete(id);

    if (job.nativeId && NativeBackgroundDownloader) {
      try {
        await NativeBackgroundDownloader.cancel(id);
      } catch (error) {
        console.warn('[DownloadManager] Could not cancel native download:', error);
      }
    } else {
      const task = this.fallbackTasks.get(id);
      if (task) {
        try {
          await task.pauseAsync();
        } catch (e) {
          Logger.debug('DownloadManager', 'Fallback task pauseAsync threw (task may be finished)', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
        this.fallbackTasks.delete(id);
      }
      await this.deleteFile(job);
    }

    this.patch(id, {
      status: 'cancelled',
      bytesDownloaded: 0,
      speedBytesPerSecond: 0,
      error: undefined,
    });
    this.stopPollingIfIdle();
    await this.persistNow();
  }

  async remove(id: string): Promise<void> {
    await this.hydrate();
    const job = this.getJob(id);
    if (!job) return;

    this.fallbackResumeData.delete(id);

    if (job.nativeId && NativeBackgroundDownloader) {
      try {
        await NativeBackgroundDownloader.remove(id);
      } catch (error) {
        console.warn('[DownloadManager] Could not remove native download:', error);
      }
    } else {
      const task = this.fallbackTasks.get(id);
      if (task) {
        try {
          await task.pauseAsync();
        } catch (e) {
          Logger.debug('DownloadManager', 'Fallback task pauseAsync threw on remove', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
        this.fallbackTasks.delete(id);
      }
      await this.deleteFile(job);
    }

    useDownloadStore.getState().removeJob(id);
    this.speedSamples.delete(id);
    this.stopPollingIfIdle();
    await this.persistNow();
  }

  async waitForCompletion(id: string): Promise<DownloadJob> {
    await this.hydrate();
    const current = this.getJob(id);
    if (current && isDownloadTerminal(current.status)) return current;

    return new Promise<DownloadJob>((resolve) => {
      let settled = false;
      const finish = (job: DownloadJob) => {
        if (settled) return;
        settled = true;
        unsubscribe();
        resolve(job);
      };
      const unsubscribe = useDownloadStore.subscribe((state) => {
        const job = state.jobs[id];
        if (!job) {
          // The job was removed (cancelled/deleted) before it reached a terminal
          // state; resolve so awaiting callers never hang.
          if (current) {
            finish({ ...current, status: 'cancelled', updatedAt: Date.now() });
          }
          return;
        }
        if (isDownloadTerminal(job.status)) {
          finish(job);
        }
      });
    });
  }

  getJob(id: string): DownloadJob | undefined {
    return useDownloadStore.getState().jobs[id];
  }

  getJobs(): DownloadJob[] {
    return Object.values(useDownloadStore.getState().jobs);
  }

  /** Subscribes to any store change; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void {
    return useDownloadStore.subscribe(listener);
  }

  getActiveJobs(): DownloadJob[] {
    return this.getJobs().filter((job) => isDownloadActive(job.status));
  }

  /** Lets an owning manager report verification/installation progress. */
  updateJob(id: string, patch: Partial<DownloadJob>): void {
    useDownloadStore.getState().patchJob(id, patch);
    this.maybePersist();
  }

  /** Re-queries native transfers; safe to call when a screen mounts/resumes. */
  async refresh(): Promise<void> {
    if (!this.hydrated) {
      await this.hydrate();
      return;
    }
    if (this.pollInFlight) return;
    this.pollInFlight = true;

    try {
      const activeNativeJobs = this.getActiveJobs().filter(
        (job) => job.nativeId && !this.fallbackTasks.has(job.id)
      );
      if (activeNativeJobs.length === 0 || !NativeBackgroundDownloader) return;

      await Promise.all(
        activeNativeJobs.map(async (job) => {
          try {
            const snapshot = await NativeBackgroundDownloader!.query(job.id);
            this.applyNativeSnapshot(job.id, snapshot);
          } catch (error) {
            console.warn(`[DownloadManager] Could not query ${job.id}:`, error);
          }
        })
      );

      this.maybePersist();
      this.stopPollingIfIdle();
    } finally {
      this.pollInFlight = false;
    }
  }

  // ─── Native reconciliation ────────────────────────────────────────────────

  private async restoreActiveDownloads(): Promise<void> {
    const jobs = this.getJobs().filter((job) => isDownloadActive(job.status));
    for (const job of jobs) {
      if (job.status === 'verifying' || job.status === 'installing') {
        // The byte transfer already finished; verification/installation is
        // re-run by the owning downloader after hydration.
        this.patch(job.id, { status: 'completed', speedBytesPerSecond: 0 });
        continue;
      }

      if (this.isNativeSupported() && NativeBackgroundDownloader) {
        try {
          const snapshot = await NativeBackgroundDownloader.query(job.id);
          if (snapshot.status === 'unknown') {
            // Without a native record we can only keep the partial file and ask
            // the user to resume through the JS fallback.
            this.patch(job.id, {
              status: 'paused',
              speedBytesPerSecond: 0,
              error: 'The download was interrupted. Tap resume to continue.',
            });
            continue;
          }

          // The journal may have been written after the native job was created;
          // adopting the id re-attaches the transfer either way.
          if (job.nativeId !== job.id) {
            this.patch(job.id, { nativeId: job.id });
          }

          this.applyNativeSnapshot(job.id, snapshot);
          if (snapshot.status === 'downloading' || snapshot.status === 'queued') {
            // Re-attach the foreground service after a force-stop or reboot.
            await NativeBackgroundDownloader.resume(job.id);
            this.patch(job.id, { status: 'downloading', error: undefined });
          }
        } catch (error) {
          console.warn(`[DownloadManager] Could not restore ${job.id}:`, error);
          this.patch(job.id, {
            status: 'paused',
            speedBytesPerSecond: 0,
            error: 'The download was interrupted. Tap resume to continue.',
          });
        }
        continue;
      }

      if (job.status === 'downloading' || job.status === 'queued') {
        this.patch(job.id, {
          status: 'paused',
          speedBytesPerSecond: 0,
          error: 'The download was interrupted. Tap resume to continue.',
        });
      }
    }
  }

  private applyNativeSnapshot(id: string, snapshot: NativeDownloadSnapshot): void {
    const job = this.getJob(id);
    if (!job) return;

    if (snapshot.status === 'unknown') {
      this.patch(id, {
        status: 'paused',
        speedBytesPerSecond: 0,
        error: snapshot.error ?? 'The download was interrupted. Tap resume to continue.',
      });
      return;
    }

    const status = mapNativeStatus(snapshot.status);
    if (status === 'failed') {
      this.patch(id, {
        status: 'failed',
        bytesDownloaded: Math.max(0, snapshot.bytesDownloaded || 0),
        totalBytes:
          snapshot.totalBytes > 0 ? snapshot.totalBytes : Math.max(job.totalBytes, 0),
        speedBytesPerSecond: 0,
        error: snapshot.error ?? 'The download failed.',
      });
      return;
    }

    const bytesDownloaded = Math.max(0, snapshot.bytesDownloaded || 0);
    const totalBytes =
      snapshot.totalBytes > 0 ? snapshot.totalBytes : Math.max(job.totalBytes, 0);
    const speed =
      status === 'downloading' ? this.computeSpeed(id, bytesDownloaded) : 0;

    this.patch(id, {
      status,
      bytesDownloaded,
      totalBytes,
      speedBytesPerSecond: speed,
      localUri: snapshot.localUri ?? job.localUri,
      error: status === 'paused' ? job.error : undefined,
    });
  }

  // ─── Foreground fallback (non-Android / dev builds) ──────────────────────

  private async runFallback(job: DownloadJob): Promise<void> {
    try {
      const target = getJobPath(job.relativeDirectory, job.fileName);
      await this.ensureDirectory(job.relativeDirectory);
      await FileSystem.deleteAsync(target, { idempotent: true });

      const task = FileSystem.createDownloadResumable(
        job.url,
        target,
        {},
        (progress) => {
          const now = Date.now();
          const bytes = Math.max(0, progress.totalBytesWritten || 0);
          const total =
            progress.totalBytesExpectedToWrite > 0
              ? progress.totalBytesExpectedToWrite
              : Math.max(job.expectedBytes ?? 0, job.totalBytes, 0);
          this.patch(job.id, {
            status: 'downloading',
            bytesDownloaded: bytes,
            totalBytes: total,
            speedBytesPerSecond: this.computeSpeed(job.id, bytes),
          });
          this.maybePersist();
        }
      );

      this.fallbackTasks.set(job.id, task);
      const result = await task.downloadAsync();
      this.fallbackTasks.delete(job.id);
      this.fallbackResumeData.delete(job.id);

      if (this.getJob(job.id)?.status === 'cancelled') return;
      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`The server returned HTTP ${result?.status ?? 'no response'}.`);
      }

      this.patch(job.id, {
        status: 'completed',
        bytesDownloaded: Math.max(0, job.totalBytes || job.expectedBytes || 0),
        speedBytesPerSecond: 0,
        localUri: result.uri,
        error: undefined,
      });
    } catch (error) {
      this.fallbackTasks.delete(job.id);
      const status = this.getJob(job.id)?.status;
      if (status === 'cancelled' || status === 'paused') return;
      this.patch(job.id, {
        status: 'failed',
        speedBytesPerSecond: 0,
        error: error instanceof Error ? error.message : 'The download failed.',
      });
    } finally {
      this.stopPollingIfIdle();
      await this.persistNow();
    }
  }

  private async resumeFallback(job: DownloadJob, resumeData: string): Promise<void> {
    try {
      const target = getJobPath(job.relativeDirectory, job.fileName);
      const task = FileSystem.createDownloadResumable(
        job.url,
        target,
        {},
        (progress) => {
          const bytes = Math.max(0, progress.totalBytesWritten || 0);
          const total =
            progress.totalBytesExpectedToWrite > 0
              ? progress.totalBytesExpectedToWrite
              : Math.max(job.expectedBytes ?? 0, job.totalBytes, 0);
          this.patch(job.id, {
            status: 'downloading',
            bytesDownloaded: bytes,
            totalBytes: total,
            speedBytesPerSecond: this.computeSpeed(job.id, bytes),
          });
          this.maybePersist();
        },
        resumeData
      );

      this.fallbackTasks.set(job.id, task);
      const result = await task.downloadAsync();

      this.fallbackTasks.delete(job.id);
      this.fallbackResumeData.delete(job.id);
      if (this.getJob(job.id)?.status === 'cancelled') return;
      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`The server returned HTTP ${result?.status ?? 'no response'}.`);
      }

      this.patch(job.id, {
        status: 'completed',
        bytesDownloaded: Math.max(0, job.totalBytes || job.expectedBytes || 0),
        speedBytesPerSecond: 0,
        localUri: result.uri,
        error: undefined,
      });
    } catch (error) {
      this.fallbackTasks.delete(job.id);
      const status = this.getJob(job.id)?.status;
      if (status === 'cancelled' || status === 'paused') return;
      this.patch(job.id, {
        status: 'failed',
        speedBytesPerSecond: 0,
        error: error instanceof Error ? error.message : 'The download failed.',
      });
    } finally {
      await this.persistNow();
    }
  }

  // ─── Shared helpers ───────────────────────────────────────────────────────

  private patch(id: string, patch: Partial<DownloadJob>): void {
    useDownloadStore.getState().patchJob(id, patch);
  }

  private computeSpeed(id: string, bytes: number): number {
    const now = Date.now();
    const previous = this.speedSamples.get(id);
    if (!previous) {
      this.speedSamples.set(id, { at: now, bytes });
      return 0;
    }

    const elapsedMs = now - previous.at;
    if (elapsedMs < 500) {
      return this.getJob(id)?.speedBytesPerSecond ?? 0;
    }

    const delta = bytes - previous.bytes;
    this.speedSamples.set(id, { at: now, bytes });
    if (delta <= 0) return 0;
    return Math.round((delta / elapsedMs) * 1000);
  }

  private ensurePolling(): void {
    if (this.pollTimer) return;
    const hasNativeWork = this.getActiveJobs().some(
      (job) => job.nativeId && !this.fallbackTasks.has(job.id)
    );
    if (!hasNativeWork || !NativeBackgroundDownloader) return;

    this.pollTimer = setInterval(() => {
      void this.refresh();
    }, POLL_INTERVAL_MS);
  }

  private stopPollingIfIdle(): void {
    const hasNativeWork = this.getActiveJobs().some(
      (job) => job.nativeId && !this.fallbackTasks.has(job.id)
    );
    if (hasNativeWork) return;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async ensureDirectory(relativeDirectory: string): Promise<void> {
    if (!FileSystem.documentDirectory) return;
    const directory = relativeDirectory.replace(/^\/+|\/+$/g, '');
    if (!directory) return;
    await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}${directory}/`, {
      intermediates: true,
    });
  }

  private async deleteFile(job: DownloadJob): Promise<void> {
    const target = getJobPath(job.relativeDirectory, job.fileName);
    try {
      await FileSystem.deleteAsync(target, { idempotent: true });
      await FileSystem.deleteAsync(`${target}.part`, { idempotent: true });
    } catch (error) {
      console.warn('[DownloadManager] Could not delete download file:', error);
    }
  }

  private maybePersist(): void {
    if (Date.now() - this.lastPersistAt < PERSIST_INTERVAL_MS) return;
    void this.persistNow();
  }

  private async persistNow(): Promise<void> {
    if (!FileSystem.documentDirectory || this.persistInFlight) return;
    this.persistInFlight = true;
    this.lastPersistAt = Date.now();

    try {
      await FileSystem.makeDirectoryAsync(JOBS_DIRECTORY, { intermediates: true });
      const payload: PersistedJobsFile = {
        version: 1,
        savedAt: Date.now(),
        jobs: this.getJobs(),
      };
      await FileSystem.writeAsStringAsync(JOBS_FILE, JSON.stringify(payload));
    } catch (error) {
      console.warn('[DownloadManager] Could not persist downloads:', error);
    } finally {
      this.persistInFlight = false;
    }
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

export const downloadManager = new DownloadManagerImpl();

export type { DownloadJob, DownloadRequest, DownloadStatus };
