/**
 * @file SpeechModelDownloader.ts
 * @description Downloads Sherpa-ONNX model files through the shared background
 * download engine so navigation, backgrounding and app restarts never lose
 * progress. Pause/resume/cancel operate on the whole model (all of its files).
 */

import * as FileSystem from 'expo-file-system/legacy';
import { downloadManager } from '../../engine/downloads/DownloadManager';
import {
  aggregateDownloadProgress,
  isDownloadActive,
} from '../../engine/downloads/downloadUtils';
import type { DownloadJob, DownloadStatus } from '../../engine/downloads/types';
import type { SpeechModelFile } from './SpeechModelCatalog';

export type DownloadProgress = {
  modelId: string;
  fileIndex: number;
  totalFiles: number;
  bytesDownloaded: number;
  totalBytes: number;
  percentage: number;
  status: DownloadStatus;
  speedBytesPerSecond?: number;
  error?: string;
};

type DownloadableFile = SpeechModelFile | { name: string; url: string; sizeBytes: number };

const MODEL_JOB_PREFIX = 'speech-model:';

/** Stable job identity for one file of a speech model. */
export function speechModelJobId(modelId: string, fileIndex: number): string {
  return `${MODEL_JOB_PREFIX}${modelId}:${fileIndex}`;
}

/** All job ids that belong to a speech model. */
export function speechModelJobPrefix(modelId: string): string {
  return `${MODEL_JOB_PREFIX}${modelId}:`;
}

/**
 * Converts an absolute app-storage path into the relative directory the native
 * service writes into (`filesDir/<relative>`).
 */
function toRelativeDirectory(absoluteDirectory: string): string {
  const root = FileSystem.documentDirectory ?? '';
  const normalizedRoot = root.replace(/\/+$/, '');
  const normalizedDir = absoluteDirectory.replace(/\/+$/, '');

  if (normalizedRoot && normalizedDir.startsWith(normalizedRoot)) {
    return normalizedDir.slice(normalizedRoot.length).replace(/^\/+/, '');
  }

  // Dev fallback: strip a file:// scheme and keep the tail after "files/".
  const withoutScheme = normalizedDir.replace(/^file:\/\//, '');
  const filesIndex = withoutScheme.indexOf('/files/');
  if (filesIndex >= 0) {
    return withoutScheme.slice(filesIndex + '/files/'.length);
  }
  return '';
}

export class SpeechModelDownloader {
  private cancelledModels = new Set<string>();
  /** One in-flight pipeline per model so pause/resume cannot start a second loop. */
  private activeRuns = new Map<string, Promise<void>>();

  async hydrate(): Promise<void> {
    await downloadManager.hydrate();
  }

  /** Jobs for a model, ordered by file index. */
  getModelJobs(modelId: string): DownloadJob[] {
    const prefix = speechModelJobPrefix(modelId);
    return downloadManager
      .getJobs()
      .filter((job) => job.id.startsWith(prefix))
      .sort((a, b) => this.fileIndex(a.id) - this.fileIndex(b.id));
  }

  /** Aggregated progress for a model, or null when nothing is tracked. */
  getProgress(modelId: string): DownloadProgress | null {
    const jobs = this.getModelJobs(modelId);
    if (jobs.length === 0) return null;

    const aggregate = aggregateDownloadProgress(jobs);
    const totalFiles = Math.max(
      jobs.reduce((max, job) => Math.max(max, Number(job.metadata?.totalFiles ?? 0)), 0),
      jobs.length
    );
    const finishedFiles = jobs.filter((job) => job.status === 'completed').length;

    return {
      modelId,
      fileIndex: Math.min(totalFiles, finishedFiles + (aggregate.status === 'completed' ? 0 : 1)),
      totalFiles,
      bytesDownloaded: aggregate.bytesDownloaded,
      totalBytes: aggregate.totalBytes,
      percentage:
        aggregate.status === 'completed'
          ? 100
          : aggregate.totalBytes > 0
          ? Math.min(99, (aggregate.bytesDownloaded / aggregate.totalBytes) * 100)
          : 0,
      status: aggregate.status,
      speedBytesPerSecond: aggregate.speedBytesPerSecond,
      error: aggregate.error,
    };
  }

  isModelActive(modelId: string): boolean {
    return this.getModelJobs(modelId).some(
      (job) => isDownloadActive(job.status) || job.status === 'paused'
    );
  }

  /**
   * Downloads every missing file for `modelId` into `destDir`. Files already
   * present with the expected size are skipped, so the same method both starts a
   * fresh download and finishes an interrupted one.
   */
  async download(
    modelId: string,
    files: DownloadableFile[],
    destDir: string,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<void> {
    await downloadManager.hydrate();

    // Pausing leaves the pipeline awaiting the paused transfer. If the user then
    // resumes, join the existing run instead of starting a parallel one.
    const activeRun = this.activeRuns.get(modelId);
    if (activeRun) return activeRun;

    const run = this.runDownload(modelId, files, destDir, onProgress).finally(() => {
      if (this.activeRuns.get(modelId) === run) {
        this.activeRuns.delete(modelId);
      }
    });
    this.activeRuns.set(modelId, run);
    return run;
  }

  private async runDownload(
    modelId: string,
    files: DownloadableFile[],
    destDir: string,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<void> {
    this.cancelledModels.delete(modelId);

    const totalFiles = files.length;
    const totalBytes = files.reduce((sum, file) => sum + (file.sizeBytes || 0), 0);
    const relativeDirectory = toRelativeDirectory(destDir);
    await FileSystem.makeDirectoryAsync(destDir, { intermediates: true });

    // Persist enough of the manifest on each job that a later resume can
    // continue files that were never started (for example after a restart).
    const manifest = files.map((file) => ({
      name: file.name,
      url: file.url,
      sizeBytes: file.sizeBytes,
    }));

    const emit = () => {
      const progress = this.getProgress(modelId);
      if (progress && onProgress) onProgress(progress);
    };

    for (let index = 0; index < files.length; index++) {
      if (this.cancelledModels.has(modelId)) {
        throw new Error(`Download of model ${modelId} was cancelled.`);
      }

      const file = files[index];
      const targetFilePath = `${destDir}/${file.name}`;
      const jobId = speechModelJobId(modelId, index);
      const trackedJob = downloadManager.getJob(jobId);

      // A completed job already owns this file; do not re-download it just
      // because the catalog's size estimate differs from the real byte count.
      if (trackedJob?.status === 'completed' && !this.cancelledModels.has(modelId)) {
        emit();
        continue;
      }

      const existingInfo = await FileSystem.getInfoAsync(targetFilePath);
      if (existingInfo.exists && existingInfo.size === file.sizeBytes) {
        emit();
        continue;
      }

      // Offline catalog placeholders are staged locally instead of downloaded.
      if (!file.url || !file.url.startsWith('http')) {
        await FileSystem.writeAsStringAsync(
          targetFilePath,
          `SHERPA_ONNX_MODEL_${modelId}_${file.name}`
        );
        emit();
        continue;
      }

      await downloadManager.start({
        id: jobId,
        kind: 'speech-model',
        url: file.url,
        fileName: file.name,
        relativeDirectory,
        title: file.name,
        description: 'Speech model file',
        expectedBytes: file.sizeBytes,
        metadata: {
          modelId,
          fileIndex: index,
          totalFiles,
          totalBytes,
          destDir,
          files: manifest,
        },
      });

      const unsubscribe = downloadManager.subscribe?.(emit);
      try {
        const finished = await downloadManager.waitForCompletion(jobId);
        if (finished.status === 'cancelled') {
          throw new Error(`Download of model ${modelId} was cancelled.`);
        }
        if (finished.status !== 'completed') {
          throw new Error(finished.error || `Could not download ${file.name}.`);
        }
      } finally {
        unsubscribe?.();
        emit();
      }
    }

    // Pad the aggregate so screens read exactly 100% when every file is ready.
    const remaining = this.getModelJobs(modelId).filter((job) => job.status !== 'completed');
    if (remaining.length === 0) {
      onProgress?.({
        modelId,
        fileIndex: totalFiles,
        totalFiles,
        bytesDownloaded: totalBytes,
        totalBytes,
        percentage: 100,
        status: 'completed',
      });
    }
  }

  /** Pauses every active file transfer for a model. */
  async pause(modelId: string): Promise<void> {
    const jobs = this.getModelJobs(modelId);
    for (const job of jobs) {
      if (isDownloadActive(job.status)) {
        await downloadManager.pause(job.id);
      }
    }
  }

  /**
   * Resumes a model download. When the original manifest was persisted with the
   * jobs, this re-enters the full pipeline so files that were never started are
   * downloaded too; otherwise it only resumes paused transfers.
   */
  async resume(modelId: string): Promise<void> {
    const jobs = this.getModelJobs(modelId);

    // Resume paused transfers first; the pipeline that paused is still awaiting
    // them and will carry on with the remaining files.
    for (const job of jobs) {
      if (job.status === 'paused') {
        await downloadManager.resume(job.id);
      }
    }

    const activeRun = this.activeRuns.get(modelId);
    if (activeRun) {
      await activeRun;
      return;
    }

    const manifest = jobs.find((job) => Array.isArray(job.metadata?.files))?.metadata;
    if (manifest && Array.isArray(manifest.files) && typeof manifest.destDir === 'string') {
      const files = (manifest.files as Array<Record<string, unknown>>)
        .map((file) => ({
          name: String(file.name ?? ''),
          url: String(file.url ?? ''),
          sizeBytes: Number(file.sizeBytes ?? 0),
        }))
        .filter((file) => file.name.length > 0);

      if (files.length > 0) {
        await this.download(modelId, files, manifest.destDir);
        return;
      }
    }
  }

  /** Cancels and forgets every transfer for a model, deleting partial files. */
  async cancel(modelId: string): Promise<void> {
    this.cancelledModels.add(modelId);
    const jobs = this.getModelJobs(modelId);
    for (const job of jobs) {
      if (job.status !== 'completed') {
        await downloadManager.cancel(job.id);
      }
      await downloadManager.remove(job.id);
    }
  }

  /** Drops completed job records after the model has been installed. */
  async clearModelJobs(modelId: string): Promise<void> {
    for (const job of this.getModelJobs(modelId)) {
      await downloadManager.remove(job.id);
    }
  }

  /** True when every tracked file has finished transferring. */
  async hasCompletedAllFiles(modelId: string): Promise<boolean> {
    await downloadManager.hydrate();
    const jobs = this.getModelJobs(modelId);
    return jobs.length > 0 && jobs.every((job) => job.status === 'completed');
  }

  /**
   * Waits for every tracked file to reach a terminal state. Used after an app
   * restart so a transfer that finished while the UI was closed still installs.
   */
  async waitForModelCompletion(
    modelId: string
  ): Promise<'completed' | 'failed' | 'cancelled' | 'missing'> {
    await downloadManager.hydrate();
    const jobs = this.getModelJobs(modelId);
    if (jobs.length === 0) return 'missing';

    for (const job of jobs) {
      const finished = await downloadManager.waitForCompletion(job.id);
      if (finished.status === 'cancelled') return 'cancelled';
      if (finished.status !== 'completed') return 'failed';
    }
    return 'completed';
  }

  private fileIndex(jobId: string): number {
    const parsed = Number.parseInt(jobId.slice(jobId.lastIndexOf(':') + 1), 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }
}

/**
 * Shared instance so a download started from one screen keeps its single
 * pipeline (and progress) when the screen unmounts and mounts again.
 */
export const speechModelDownloader = new SpeechModelDownloader();
