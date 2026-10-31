import * as FileSystem from 'expo-file-system/legacy';
import { AvailableModels, type ModelInfo } from '../../constants/ModelCatalog';

export interface DownloadProgress {
  modelId: string;
  bytesDownloaded: number;
  totalBytes: number;
  percentage: number;
  speedMBps?: number;
  status: 'idle' | 'downloading' | 'verifying' | 'completed' | 'failed' | 'cancelled';
  error?: string;
}

export const PRIMARY_MODEL_ID = 'qwen2.5-0.5b-instruct-q4_k_m';
export const PRIMARY_MODEL_FILENAME = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';
const MODEL_DIRECTORY = `${FileSystem.documentDirectory || ''}models/`;

/** Downloads supported GGUF models into app-private storage with multi-path discovery and cancellation. */
export class ModelDownloader {
  private activeDownloads = new Map<string, DownloadProgress>();
  private activeTasks = new Map<string, FileSystem.DownloadResumable>();
  private onProgressCallback: ((progress: DownloadProgress) => void) | null = null;
  private lastProgressTime = 0;
  private lastProgressBytes = 0;

  static getModelPath(modelId = PRIMARY_MODEL_ID): string {
    const model = AvailableModels.find((item) => item.id === modelId);
    return `${MODEL_DIRECTORY}${model?.fileName || PRIMARY_MODEL_FILENAME}`;
  }

  setProgressCallback(cb: (progress: DownloadProgress) => void): void {
    this.onProgressCallback = cb;
  }

  async isModelInstalled(modelId = PRIMARY_MODEL_ID): Promise<boolean> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) return false;

    // 1. Check primary app directory
    const defaultPath = ModelDownloader.getModelPath(modelId);
    try {
      const info = await FileSystem.getInfoAsync(defaultPath);
      if (info.exists && (info.size || 0) >= model.minimumValidBytes) {
        return true;
      }
    } catch {}

    // 2. Check alternative device paths (e.g. pushed via ADB, downloaded in storage)
    const altPaths = [
      `/data/local/tmp/${model.fileName}`,
      `/sdcard/Download/${model.fileName}`,
      `${FileSystem.documentDirectory || ''}${model.fileName}`,
    ];

    for (const alt of altPaths) {
      try {
        const altInfo = await FileSystem.getInfoAsync(alt);
        if (altInfo.exists && (altInfo.size || 0) >= model.minimumValidBytes) {
          // Mirror to app-private directory so the app retains persistent ownership
          try {
            await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
            await FileSystem.copyAsync({ from: alt, to: defaultPath });
            console.log(`[ModelDownloader] Mirrored model from ${alt} to ${defaultPath}`);
          } catch (mirrorErr) {
            console.log(`[ModelDownloader] Using existing path at ${alt}`);
          }
          return true;
        }
      } catch {}
    }

    return false;
  }

  async downloadModel(modelId: string): Promise<boolean> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) throw new Error('Choose a supported model from the model library.');
    if (!FileSystem.documentDirectory) throw new Error('Private app storage is unavailable.');

    // If already installed, return early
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

    await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
    const modelPath = ModelDownloader.getModelPath(modelId);
    const temporaryPath = `${modelPath}.download`;
    await FileSystem.deleteAsync(temporaryPath, { idempotent: true });

    this.lastProgressTime = Date.now();
    this.lastProgressBytes = 0;

    this.publish({
      modelId,
      bytesDownloaded: 0,
      totalBytes: model.fileSizeBytes,
      percentage: 0,
      status: 'downloading',
    });

    try {
      const task = FileSystem.createDownloadResumable(
        model.downloadUrl,
        temporaryPath,
        {},
        ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
          const now = Date.now();
          const elapsedSec = (now - this.lastProgressTime) / 1000;
          let speedMBps: number | undefined;

          if (elapsedSec >= 0.5) {
            const bytesDiff = totalBytesWritten - this.lastProgressBytes;
            speedMBps = Number(((bytesDiff / elapsedSec) / (1024 * 1024)).toFixed(1));
            this.lastProgressTime = now;
            this.lastProgressBytes = totalBytesWritten;
          }

          const expected = totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : model.fileSizeBytes;
          this.publish({
            modelId,
            bytesDownloaded: totalBytesWritten,
            totalBytes: expected,
            percentage: Math.min(99, Math.floor((totalBytesWritten / expected) * 100)),
            speedMBps,
            status: 'downloading',
          });
        },
      );

      this.activeTasks.set(modelId, task);
      const result = await task.downloadAsync();
      this.activeTasks.delete(modelId);

      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`Model download failed with HTTP ${result?.status ?? 'no response'}.`);
      }

      this.publish({
        modelId,
        bytesDownloaded: model.fileSizeBytes,
        totalBytes: model.fileSizeBytes,
        percentage: 99,
        status: 'verifying',
      });

      const info = await FileSystem.getInfoAsync(temporaryPath);
      if (!info.exists || (info.size || 0) < model.minimumValidBytes) {
        throw new Error('Downloaded model file is incomplete. Check your connection and try again.');
      }

      await FileSystem.deleteAsync(modelPath, { idempotent: true });
      await FileSystem.moveAsync({ from: temporaryPath, to: modelPath });

      this.publish({
        modelId,
        bytesDownloaded: info.size || model.fileSizeBytes,
        totalBytes: info.size || model.fileSizeBytes,
        percentage: 100,
        status: 'completed',
      });

      return true;
    } catch (error: any) {
      this.activeTasks.delete(modelId);
      await FileSystem.deleteAsync(temporaryPath, { idempotent: true }).catch(() => {});
      const isCancelled = error?.message?.toLowerCase().includes('cancel');
      this.publish({
        modelId,
        bytesDownloaded: 0,
        totalBytes: model.fileSizeBytes,
        percentage: 0,
        status: isCancelled ? 'cancelled' : 'failed',
        error: isCancelled ? 'Download cancelled' : error?.message || 'Model download failed.',
      });
      throw error;
    }
  }

  async cancelDownload(modelId: string): Promise<void> {
    const task = this.activeTasks.get(modelId);
    if (task) {
      try {
        await task.cancelAsync();
      } catch {}
      this.activeTasks.delete(modelId);
    }
    const modelPath = ModelDownloader.getModelPath(modelId);
    await FileSystem.deleteAsync(`${modelPath}.download`, { idempotent: true }).catch(() => {});
    this.publish({
      modelId,
      bytesDownloaded: 0,
      totalBytes: 0,
      percentage: 0,
      status: 'cancelled',
    });
  }

  getProgress(modelId: string): DownloadProgress | undefined {
    return this.activeDownloads.get(modelId);
  }

  async deleteModel(modelId: string): Promise<void> {
    if (modelId === PRIMARY_MODEL_ID) {
      // Allow re-downloading default model if needed
    }
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) throw new Error('Choose a supported model from the model library.');
    await FileSystem.deleteAsync(ModelDownloader.getModelPath(modelId), { idempotent: true });
    // Also clean up any temporary push in /data/local/tmp
    await FileSystem.deleteAsync(`/data/local/tmp/${model.fileName}`, { idempotent: true }).catch(() => {});
  }

  private publish(progress: DownloadProgress) {
    this.activeDownloads.set(progress.modelId, progress);
    this.onProgressCallback?.({ ...progress });
  }
}

export function getPrimaryModel(): ModelInfo | undefined {
  return AvailableModels.find((model) => model.id === PRIMARY_MODEL_ID);
}
