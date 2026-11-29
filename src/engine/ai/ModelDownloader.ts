import * as FileSystem from 'expo-file-system/legacy';
import { eventEmitter, hashFileSha256 } from '../../../modules/expo-voice-service/src';
import type { ModelHashProgress } from '../../../modules/expo-voice-service/src';
import { AvailableModels, type ModelInfo } from '../../constants/ModelCatalog';
import { logModelDownload, logAppActivity } from '../privacy/InternalNetworkActivityLogger';
import { sendDownloadCompleteNotification } from '../../utils/DownloadNotificationService';
import { Logger } from '../diagnostics/Logger';
import { downloadManager } from '../downloads/DownloadManager';
import type { DownloadJob } from '../downloads/types';
import {
  createSha256Hasher,
  finishSha256,
  formatModelChecksum,
  hasValidGgufMagic,
  matchesExpectedSha256,
  parseModelChecksum,
  updateSha256FromBase64,
  type ModelChecksum,
} from './ModelFileValidator';

export interface DownloadProgress {
  modelId: string;
  bytesDownloaded: number;
  totalBytes: number;
  percentage: number;
  speedMBps?: number;
  status:
    | 'idle'
    | 'queued'
    | 'downloading'
    | 'paused'
    | 'verifying'
    | 'installing'
    | 'completed'
    | 'failed'
    | 'cancelled';
  error?: string;
  /** Bytes hashed so far while `status` is `verifying`. */
  verificationBytes?: number;
  verificationTotalBytes?: number;
}

export const PRIMARY_MODEL_ID = 'qwen3-0.6b-litertlm';
export const PRIMARY_MODEL_FILENAME = 'Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm';
export const MODEL_STORAGE_LIMIT = 2;
const MODEL_DIRECTORY = `${FileSystem.documentDirectory || ''}models/`;
// Hashing runs on the JS thread. Smaller chunks bound how long the UI can be
// blocked while a large model is verified for the first time.
const MODEL_HASH_CHUNK_BYTES = 1024 * 1024;

/**
 * Verified model files shared by every downloader instance. Call sites create a
 * fresh `ModelDownloader` per action, so a per-instance cache would re-hash the
 * entire model (hundreds of MB) on every screen navigation.
 */
const verifiedFiles = new Map<string, { statKey: string; sha256: string }>();

/** Downloads supported GGUF models into app-private storage and verifies their SHA-256 integrity. */
export function modelDownloadJobId(modelId: string): string {
  return `llm-model:${modelId}`;
}

export class ModelDownloader {
  private activeDownloads = new Map<string, DownloadProgress>();
  private onProgressCallback: ((progress: DownloadProgress) => void) | null = null;
  private finalizingJobs = new Set<string>();
  /** In-flight pipelines so pause/resume taps join instead of starting a second one. */
  private downloadRuns = new Map<string, Promise<boolean>>();

  static getModelPath(modelId = PRIMARY_MODEL_ID): string {
    const model = AvailableModels.find((item) => item.id === modelId);
    return `${MODEL_DIRECTORY}${model?.fileName || PRIMARY_MODEL_FILENAME}`;
  }

  setProgressCallback(cb: (progress: DownloadProgress) => void): void {
    this.onProgressCallback = cb;
  }

  async resolveInstalledModelPath(modelId = PRIMARY_MODEL_ID): Promise<string | null> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) return null;

    const defaultPath = ModelDownloader.getModelPath(modelId);
    const altPaths = [
      `/data/local/tmp/${model.fileName}`,
      `/sdcard/Download/${model.fileName}`,
      `${FileSystem.documentDirectory || ''}${model.fileName}`,
    ];

    for (const path of [defaultPath, ...altPaths]) {
      let info: FileSystem.FileInfo;
      try {
        info = await FileSystem.getInfoAsync(path);
      } catch (error) {
        console.warn(`[ModelDownloader] Could not inspect model candidate ${path}:`, error);
        continue;
      }

      if (!info.exists) continue;
      try {
        const verification = await this.verifyModelFile(path, model, path === defaultPath);
        if (!verification) {
          console.warn(`[ModelDownloader] Ignoring incomplete or invalid GGUF model at ${path}.`);
          continue;
        }
      } catch (error) {
        console.warn(`[ModelDownloader] Could not validate model candidate ${path}:`, error);
        continue;
      }
      if (path === defaultPath) return defaultPath;

      try {
        await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
        await FileSystem.deleteAsync(defaultPath, { idempotent: true });
        await FileSystem.deleteAsync(`${defaultPath}.sha256`, { idempotent: true });
        verifiedFiles.delete(defaultPath);
        await FileSystem.copyAsync({ from: path, to: defaultPath });
        if (!(await this.verifyModelFile(defaultPath, model, true))) {
          await FileSystem.deleteAsync(defaultPath, { idempotent: true });
          await FileSystem.deleteAsync(`${defaultPath}.sha256`, { idempotent: true });
          throw new Error('The copied model failed GGUF validation.');
        }
        console.log(`[ModelDownloader] Mirrored model from ${path} to ${defaultPath}`);
        return defaultPath;
      } catch (error) {
        console.warn(`[ModelDownloader] Could not copy model into private app storage from ${path}:`, error);
        try {
          await FileSystem.deleteAsync(defaultPath, { idempotent: true });
          await FileSystem.deleteAsync(`${defaultPath}.sha256`, { idempotent: true });
        } catch (cleanupError) {
          console.warn('[ModelDownloader] Could not remove an incomplete private model copy:', cleanupError);
        }
        verifiedFiles.delete(defaultPath);
      }
    }

    return null;
  }

  private async readStoredChecksum(path: string): Promise<ModelChecksum | null> {
    const checksumPath = `${path}.sha256`;
    try {
      const checksumInfo = await FileSystem.getInfoAsync(checksumPath);
      if (!checksumInfo.exists) return null;
      return parseModelChecksum(await FileSystem.readAsStringAsync(checksumPath));
    } catch (error) {
      console.warn(`[ModelDownloader] Could not read the stored checksum for ${path}:`, error);
      return null;
    }
  }

  private async verifyModelFile(
    path: string,
    model: ModelInfo,
    verifyStoredChecksum: boolean,
    onHashProgress?: (bytesHashed: number, totalBytes: number) => void
  ): Promise<{ fileSizeBytes: number; sha256: string } | null> {
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists || info.size < model.minimumValidBytes) return null;
    if (model.fileName.toLowerCase().endsWith('.gguf')) {
      const header = await FileSystem.readAsStringAsync(path, {
        encoding: 'utf8',
        position: 0,
        length: 4,
      });
      if (!hasValidGgufMagic(header)) return null;
    }

    const modificationTime =
      typeof info.modificationTime === 'number' && info.modificationTime > 0
        ? info.modificationTime
        : undefined;
    const statKey = modificationTime !== undefined ? `${info.size}:${modificationTime}` : null;

    // 1. In-memory fast path shared across downloader instances.
    const cached = verifyStoredChecksum && statKey ? verifiedFiles.get(path) : undefined;
    if (cached?.statKey === statKey) {
      if (!matchesExpectedSha256(model.sha256, cached.sha256)) {
        throw new Error(`The trusted SHA-256 checksum for ${model.name} does not match.`);
      }
      return { fileSizeBytes: info.size, sha256: cached.sha256 };
    }

    // 2. Persisted fast path: trust the recorded digest when the file has not
    // changed since it was verified. Without this, every cold start re-hashed
    // the whole model on the JS thread and froze the UI for tens of seconds.
    // Legacy records (no modification time) are trusted on a size match and
    // upgraded below; the digest still has to match the pinned catalog value.
    const stored = verifyStoredChecksum ? await this.readStoredChecksum(path) : null;
    const storedMatchesFile =
      stored !== null &&
      stored.fileSizeBytes === info.size &&
      (stored.modificationTime === undefined || stored.modificationTime === modificationTime);
    if (stored && storedMatchesFile) {
      if (!matchesExpectedSha256(model.sha256, stored.sha256)) {
        throw new Error(`The installed ${model.name} file failed its SHA-256 integrity check.`);
      }
      if (stored.modificationTime !== modificationTime && modificationTime !== undefined) {
        await FileSystem.writeAsStringAsync(
          `${path}.sha256`,
          formatModelChecksum(info.size, stored.sha256, modificationTime)
        );
      }
      if (statKey) verifiedFiles.set(path, { statKey, sha256: stored.sha256 });
      return { fileSizeBytes: info.size, sha256: stored.sha256 };
    }

    // 3. Slow path: hash once, then upgrade legacy checksum records with the
    // file's modification time so the next launch can take the fast path.
    const sha256 = await this.computeSha256(path, info.size, onHashProgress);
    if (!matchesExpectedSha256(model.sha256, sha256)) {
      throw new Error(`The trusted SHA-256 checksum for ${model.name} does not match.`);
    }

    if (verifyStoredChecksum) {
      if (stored && (stored.fileSizeBytes !== info.size || stored.sha256 !== sha256)) {
        throw new Error(`The installed ${model.name} file failed its SHA-256 integrity check.`);
      }
      if (!stored || stored.modificationTime !== modificationTime) {
        await FileSystem.writeAsStringAsync(
          `${path}.sha256`,
          formatModelChecksum(info.size, sha256, modificationTime)
        );
      }
      if (statKey) verifiedFiles.set(path, { statKey, sha256 });
    }
    return { fileSizeBytes: info.size, sha256 };
  }

  private async computeSha256(
    path: string,
    fileSizeBytes: number,
    onProgress?: (bytesHashed: number, totalBytes: number) => void
  ): Promise<string> {
    // Native hashing streams the file off the JS thread, so verifying a
    // multi-hundred-megabyte model takes seconds instead of minutes.
    const emitter = eventEmitter as unknown as
      | {
          addListener: (
            eventName: string,
            listener: (event: ModelHashProgress) => void
          ) => { remove: () => void };
        }
      | null;
    let subscription: { remove: () => void } | null = null;
    if (onProgress && emitter) {
      subscription = emitter.addListener('onModelHashProgress', (event) => {
        if (event.path !== path) return;
        onProgress(event.bytesHashed, event.totalBytes);
      });
    }
    try {
      const nativeHash = await hashFileSha256(path);
      if (nativeHash) return nativeHash;
    } catch (error) {
      console.warn(
        `[ModelDownloader] Native SHA-256 hashing failed for ${path}; falling back to JavaScript:`,
        error
      );
    } finally {
      subscription?.remove();
    }

    // Fallback for environments without the native module (Expo Go, iOS, web).
    const hasher = createSha256Hasher();
    for (let position = 0; position < fileSizeBytes; position += MODEL_HASH_CHUNK_BYTES) {
      const length = Math.min(MODEL_HASH_CHUNK_BYTES, fileSizeBytes - position);
      const chunk = await FileSystem.readAsStringAsync(path, {
        encoding: 'base64',
        position,
        length,
      });
      if (updateSha256FromBase64(hasher, chunk) !== length) {
        throw new Error(`Could not read all bytes while verifying ${path}.`);
      }
      onProgress?.(Math.min(position + length, fileSizeBytes), fileSizeBytes);
      // CryptoJS hashes synchronously on the JS thread. Yield between chunks so
      // taps, scrolling and navigation stay responsive during the first-time
      // verification of a large model.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    return finishSha256(hasher);
  }

  async isModelInstalled(modelId = PRIMARY_MODEL_ID): Promise<boolean> {
    return (await this.resolveInstalledModelPath(modelId)) !== null;
  }

  async downloadModel(modelId: string): Promise<boolean> {
    // A paused download keeps its pipeline awaiting the transfer. Joining it on
    // resume avoids verifying/installing the same file twice.
    const activeRun = this.downloadRuns.get(modelId);
    if (activeRun) return activeRun;

    const run = this.runDownloadModel(modelId).finally(() => {
      if (this.downloadRuns.get(modelId) === run) {
        this.downloadRuns.delete(modelId);
      }
    });
    this.downloadRuns.set(modelId, run);
    return run;
  }

  private async runDownloadModel(modelId: string): Promise<boolean> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) throw new Error('Choose a supported model from the model library.');
    if (!FileSystem.documentDirectory) throw new Error('Private app storage is unavailable.');
    await downloadManager.hydrate();

    const jobId = modelDownloadJobId(modelId);
    const existingJob = downloadManager.getJob(jobId);
    if (existingJob?.status === 'downloading' || existingJob?.status === 'queued') {
      throw new Error(`${model.name} is already downloading.`);
    }

    if (await this.isModelInstalled(modelId)) {
      this.publish({
        modelId,
        bytesDownloaded: model.fileSizeBytes,
        totalBytes: model.fileSizeBytes,
        percentage: 100,
        status: 'completed',
      });
      return true;
    }

    // A previous session finished the transfer but was interrupted before the
    // file was verified and installed. Finish that work instead of re-downloading.
    if (existingJob?.status === 'completed' && !existingJob.finalized) {
      if (await this.finalizeDownloadedModel(existingJob)) {
        await downloadManager.remove(jobId);
      }
      return true;
    }
    if ((await this.countInstalledModels()) >= MODEL_STORAGE_LIMIT) {
      throw new Error(
        `Storage limit reached. Remove one of the ${MODEL_STORAGE_LIMIT} installed models before downloading another.`
      );
    }

    await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
    const modelPath = ModelDownloader.getModelPath(modelId);
    const temporaryPath = `${modelPath}.download`;
    await FileSystem.deleteAsync(`${temporaryPath}.sha256`, { idempotent: true });

    this.publish({
      modelId,
      bytesDownloaded: existingJob?.bytesDownloaded ?? 0,
      totalBytes: model.fileSizeBytes,
      percentage: 0,
      status: existingJob?.status === 'paused' ? 'paused' : 'downloading',
    });

    try {
      await downloadManager.start({
        id: jobId,
        kind: 'llm-model',
        url: model.downloadUrl,
        // The native service writes the partial/final transfer here; the
        // downloader verifies the GGUF file before moving it into place.
        fileName: `${model.fileName}.download`,
        relativeDirectory: 'models',
        title: model.name,
        description: 'Downloading the model for offline inference',
        expectedBytes: model.fileSizeBytes,
        metadata: { modelId },
      });

      const finishedJob = await downloadManager.waitForCompletion(jobId);
      if (finishedJob.status === 'cancelled') {
        throw new Error('Download cancelled');
      }
      if (finishedJob.status !== 'completed') {
        throw new Error(finishedJob.error || 'Model download failed.');
      }

      if (await this.finalizeDownloadedModel(finishedJob)) {
        await downloadManager.remove(jobId);
      }
      return true;
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error || 'Model download failed.');
      const current = downloadManager.getJob(jobId);
      const isCancelled = current?.status === 'cancelled' || errorMsg.toLowerCase().includes('cancel');
      if (current && !isCancelled && current.status !== 'failed' && current.status !== 'paused') {
        downloadManager.updateJob(jobId, {
          status: 'failed',
          error: errorMsg,
        });
      }
      if (!isCancelled && (current?.bytesDownloaded ?? 0) > 0) {
        try {
          logAppActivity(
            `Model: ${model.name}`,
            'download',
            `Partial model download for ${model.name}`,
            current?.bytesDownloaded ?? 0
          );
        } catch (e) {
          Logger.debug('ModelDownloader', 'logAppActivity error', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
      this.publish({
        modelId,
        bytesDownloaded: 0,
        totalBytes: model.fileSizeBytes,
        percentage: 0,
        status: isCancelled ? 'cancelled' : 'failed',
        error: isCancelled ? 'Download cancelled' : errorMsg,
      });
      throw error;
    }
  }

  /**
   * Verifies a completed transfer and atomically installs it. Safe to call
   * again after an app restart; the method is guarded per job.
   */
  async finalizeDownloadedModel(job: DownloadJob): Promise<boolean> {
    if (job.finalized) return true;
    if (this.finalizingJobs.has(job.id)) return false;

    const modelId = typeof job.metadata?.modelId === 'string' ? job.metadata.modelId : undefined;
    if (!modelId) throw new Error('The model download is missing its model identifier.');
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) throw new Error('The downloaded model is not in the catalog.');

    const modelPath = ModelDownloader.getModelPath(modelId);
    const temporaryPath =
      job.localUri ?? `${FileSystem.documentDirectory || ''}${job.relativeDirectory}/${job.fileName}`;
    let targetMoved = false;
    this.finalizingJobs.add(job.id);

    downloadManager.updateJob(job.id, {
      status: 'verifying',
      bytesDownloaded: model.fileSizeBytes,
      totalBytes: model.fileSizeBytes,
      speedBytesPerSecond: 0,
      verificationBytes: 0,
      verificationTotalBytes: model.fileSizeBytes,
    });

    try {
      const verified = await this.verifyModelFile(
        temporaryPath,
        model,
        false,
        (bytesHashed, totalBytes) => {
          downloadManager.updateJob(job.id, {
            status: 'verifying',
            verificationBytes: bytesHashed,
            verificationTotalBytes: totalBytes || model.fileSizeBytes,
          });
          this.publish({
            modelId,
            bytesDownloaded: model.fileSizeBytes,
            totalBytes: model.fileSizeBytes,
            percentage: 99,
            verificationBytes: bytesHashed,
            verificationTotalBytes: totalBytes || model.fileSizeBytes,
            status: 'verifying',
          });
        }
      );
      if (!verified) {
        throw new Error(
          'Downloaded file is incomplete or is not a valid GGUF model. Check the source and try again.'
        );
      }

      await FileSystem.deleteAsync(modelPath, { idempotent: true });
      await FileSystem.deleteAsync(`${modelPath}.sha256`, { idempotent: true });
      verifiedFiles.delete(modelPath);
      await FileSystem.moveAsync({ from: temporaryPath, to: modelPath });
      targetMoved = true;

      const installedInfo = await FileSystem.getInfoAsync(modelPath);
      if (!installedInfo.exists) {
        throw new Error('The verified model file was not found after installation.');
      }
      const installedModificationTime =
        typeof installedInfo.modificationTime === 'number' && installedInfo.modificationTime > 0
          ? installedInfo.modificationTime
          : undefined;
      await FileSystem.writeAsStringAsync(
        `${modelPath}.sha256`,
        formatModelChecksum(verified.fileSizeBytes, verified.sha256, installedModificationTime)
      );
      if (installedModificationTime !== undefined) {
        verifiedFiles.set(modelPath, {
          statKey: `${installedInfo.size}:${installedModificationTime}`,
          sha256: verified.sha256,
        });
      }

      try {
        logModelDownload(model.name, verified.fileSizeBytes);
      } catch (e) {
        Logger.debug('ModelDownloader', 'logModelDownload error', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
      try {
        void sendDownloadCompleteNotification(
          'Model Ready',
          model.name + ' has finished downloading and is ready for offline inference.'
        );
      } catch (e) {
        Logger.debug('ModelDownloader', 'sendDownloadCompleteNotification error', {
          error: e instanceof Error ? e.message : String(e),
        });
      }

      downloadManager.updateJob(job.id, {
        status: 'completed',
        bytesDownloaded: verified.fileSizeBytes,
        totalBytes: verified.fileSizeBytes,
        speedBytesPerSecond: 0,
        verificationBytes: undefined,
        verificationTotalBytes: undefined,
        finalized: true,
        error: undefined,
      });
      this.publish({
        modelId,
        bytesDownloaded: verified.fileSizeBytes,
        totalBytes: verified.fileSizeBytes,
        percentage: 100,
        status: 'completed',
      });
      return true;
    } catch (error: unknown) {
      if (targetMoved) {
        try {
          await FileSystem.deleteAsync(modelPath, { idempotent: true });
          await FileSystem.deleteAsync(`${modelPath}.sha256`, { idempotent: true });
          verifiedFiles.delete(modelPath);
        } catch (cleanupError) {
          console.warn(
            '[ModelDownloader] Could not remove model with incomplete integrity metadata:',
            cleanupError
          );
        }
      }
      try {
        await FileSystem.deleteAsync(temporaryPath, { idempotent: true });
        await FileSystem.deleteAsync(`${temporaryPath}.sha256`, { idempotent: true });
      } catch (cleanupError) {
        console.warn('[ModelDownloader] Could not remove incomplete download:', cleanupError);
      }
      downloadManager.updateJob(job.id, {
        status: 'failed',
        speedBytesPerSecond: 0,
        error: (error instanceof Error ? error.message : String(error)) || 'Model verification failed.',
      });
      throw error;
    } finally {
      this.finalizingJobs.delete(job.id);
    }
  }

  /** Re-attaches completed transfers that finished while the app was closed. */
  async recoverPendingDownloads(): Promise<void> {
    await downloadManager.hydrate();
    const jobs = downloadManager
      .getJobs()
      .filter(
        (job) =>
          job.kind === 'llm-model' &&
          ['completed', 'verifying', 'installing'].includes(job.status)
      );

    for (const job of jobs) {
      const modelId = typeof job.metadata?.modelId === 'string' ? job.metadata.modelId : undefined;

      // A previous run already verified and installed this file; only the stale
      // bookkeeping record is left behind.
      if (job.finalized) {
        await downloadManager.remove(job.id);
        continue;
      }

      try {
        // The install may have completed right before the process was killed.
        if (modelId && (await this.isModelInstalled(modelId))) {
          downloadManager.updateJob(job.id, {
            status: 'completed',
            finalized: true,
            error: undefined,
          });
          await downloadManager.remove(job.id);
          continue;
        }
        // Another caller may already be verifying this transfer; only the owner
        // of the verification removes the job record.
        if (await this.finalizeDownloadedModel(job)) {
          await downloadManager.remove(job.id);
        }
      } catch (error) {
        console.warn(`[ModelDownloader] Could not recover model download ${job.id}:`, error);
      }
    }
  }

  async pauseDownload(modelId: string): Promise<void> {
    await downloadManager.pause(modelDownloadJobId(modelId));
    const job = downloadManager.getJob(modelDownloadJobId(modelId));
    if (job) this.publish(this.toProgress(modelId, job));
  }

  async resumeDownload(modelId: string): Promise<void> {
    await downloadManager.resume(modelDownloadJobId(modelId));
    const job = downloadManager.getJob(modelDownloadJobId(modelId));
    if (job) this.publish(this.toProgress(modelId, job));
  }

  async cancelDownload(modelId: string): Promise<void> {
    const jobId = modelDownloadJobId(modelId);
    await downloadManager.cancel(jobId);
    const modelPath = ModelDownloader.getModelPath(modelId);
    await FileSystem.deleteAsync(`${modelPath}.download`, { idempotent: true });
    await FileSystem.deleteAsync(`${modelPath}.download.part`, { idempotent: true });
    await FileSystem.deleteAsync(`${modelPath}.download.sha256`, { idempotent: true });
    // Drop the cancelled record so settings rows return to the Download state.
    await downloadManager.remove(jobId);
    this.publish({
      modelId,
      bytesDownloaded: 0,
      totalBytes: 0,
      percentage: 0,
      status: 'cancelled',
    });
  }

  getProgress(modelId: string): DownloadProgress | undefined {
    const job = downloadManager.getJob(modelDownloadJobId(modelId));
    if (job) return this.toProgress(modelId, job);
    return this.activeDownloads.get(modelId);
  }

  private toProgress(modelId: string, job: DownloadJob): DownloadProgress {
    const percentage =
      job.status === 'completed'
        ? 100
        : job.totalBytes > 0
        ? Math.min(99, Math.round((job.bytesDownloaded / job.totalBytes) * 100))
        : 0;
    return {
      modelId,
      bytesDownloaded: job.bytesDownloaded,
      totalBytes: job.totalBytes,
      percentage,
      speedMBps:
        job.speedBytesPerSecond > 0
          ? Number((job.speedBytesPerSecond / (1024 * 1024)).toFixed(1))
          : undefined,
      status: job.status,
      error: job.error,
      verificationBytes: job.verificationBytes,
      verificationTotalBytes: job.verificationTotalBytes,
    };
  }

  async deleteModel(modelId: string): Promise<void> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) throw new Error('Choose a supported model from the model library.');
    await downloadManager.remove(modelDownloadJobId(modelId));
    const modelPath = ModelDownloader.getModelPath(modelId);
    await FileSystem.deleteAsync(modelPath, { idempotent: true });
    await FileSystem.deleteAsync(`${modelPath}.sha256`, { idempotent: true });
    await FileSystem.deleteAsync(`${modelPath}.download`, { idempotent: true });
    await FileSystem.deleteAsync(`${modelPath}.download.part`, { idempotent: true });
    await FileSystem.deleteAsync(`${modelPath}.download.sha256`, { idempotent: true });
    verifiedFiles.delete(modelPath);
  }

  async countInstalledModels(): Promise<number> {
    const statuses = await Promise.all(
      AvailableModels.map(async (model) => {
        const path = ModelDownloader.getModelPath(model.id);
        try {
          return !!(await this.verifyModelFile(path, model, true));
        } catch (error) {
          console.warn(`[ModelDownloader] Could not check installed model ${model.id}:`, error);
          return false;
        }
      })
    );
    return statuses.filter(Boolean).length;
  }

  private publish(progress: DownloadProgress) {
    this.activeDownloads.set(progress.modelId, progress);
    this.onProgressCallback?.({ ...progress });
  }
}

/** Shared instance so screens and the app bootstrap observe the same progress. */
export const modelDownloader = new ModelDownloader();

export function getPrimaryModel(): ModelInfo | undefined {
  return AvailableModels.find((model) => model.id === PRIMARY_MODEL_ID);
}
