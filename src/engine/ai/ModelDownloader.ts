import * as FileSystem from 'expo-file-system/legacy';
import { AvailableModels, type ModelInfo } from '../../constants/ModelCatalog';

export interface DownloadProgress {
  modelId: string;
  bytesDownloaded: number;
  totalBytes: number;
  percentage: number;
  status: 'idle' | 'downloading' | 'verifying' | 'completed' | 'failed';
  error?: string;
}

export const PRIMARY_MODEL_ID = 'qwen2.5-0.5b-instruct-q4_k_m';
export const PRIMARY_MODEL_FILENAME = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';
const MODEL_DIRECTORY = `${FileSystem.documentDirectory || ''}models/`;
const MODEL_PATH = `${MODEL_DIRECTORY}${PRIMARY_MODEL_FILENAME}`;
const MODEL_URL = 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf';
const MINIMUM_VALID_BYTES = 450_000_000;

/** Downloads the single supported GGUF into app-private storage. */
export class ModelDownloader {
  private activeDownloads = new Map<string, DownloadProgress>();
  private onProgressCallback: ((progress: DownloadProgress) => void) | null = null;

  static getModelPath(): string { return MODEL_PATH; }

  setProgressCallback(cb: (progress: DownloadProgress) => void): void {
    this.onProgressCallback = cb;
  }

  async isModelInstalled(): Promise<boolean> {
    if (!FileSystem.documentDirectory) return false;
    try {
      const info = await FileSystem.getInfoAsync(MODEL_PATH);
      return info.exists && (info.size || 0) >= MINIMUM_VALID_BYTES;
    } catch {
      return false;
    }
  }

  async downloadModel(modelId: string): Promise<boolean> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model || modelId !== PRIMARY_MODEL_ID) {
      throw new Error('Only Qwen 2.5 0.5B currently has a verified in-app download source.');
    }
    if (!FileSystem.documentDirectory) throw new Error('Private app storage is unavailable.');

    await FileSystem.makeDirectoryAsync(MODEL_DIRECTORY, { intermediates: true });
    const temporaryPath = `${MODEL_PATH}.download`;
    await FileSystem.deleteAsync(temporaryPath, { idempotent: true });
    this.publish({ modelId, bytesDownloaded: 0, totalBytes: model.fileSizeBytes, percentage: 0, status: 'downloading' });

    try {
      const task = FileSystem.createDownloadResumable(
        MODEL_URL,
        temporaryPath,
        {},
        ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
          const expected = totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : model.fileSizeBytes;
          this.publish({
            modelId,
            bytesDownloaded: totalBytesWritten,
            totalBytes: expected,
            percentage: Math.min(99, Math.floor((totalBytesWritten / expected) * 100)),
            status: 'downloading',
          });
        },
      );
      const result = await task.downloadAsync();
      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`Model download failed with HTTP ${result?.status ?? 'no response'}.`);
      }

      this.publish({ modelId, bytesDownloaded: model.fileSizeBytes, totalBytes: model.fileSizeBytes, percentage: 99, status: 'verifying' });
      const info = await FileSystem.getInfoAsync(temporaryPath);
      if (!info.exists || (info.size || 0) < MINIMUM_VALID_BYTES) {
        throw new Error('Downloaded model file is incomplete. Check the connection and try again.');
      }
      await FileSystem.deleteAsync(MODEL_PATH, { idempotent: true });
      await FileSystem.moveAsync({ from: temporaryPath, to: MODEL_PATH });
      this.publish({ modelId, bytesDownloaded: info.size || model.fileSizeBytes, totalBytes: info.size || model.fileSizeBytes, percentage: 100, status: 'completed' });
      return true;
    } catch (error: any) {
      await FileSystem.deleteAsync(temporaryPath, { idempotent: true }).catch(() => {});
      this.publish({
        modelId,
        bytesDownloaded: 0,
        totalBytes: model.fileSizeBytes,
        percentage: 0,
        status: 'failed',
        error: error?.message || 'Model download failed.',
      });
      throw error;
    }
  }

  getProgress(modelId: string): DownloadProgress | undefined { return this.activeDownloads.get(modelId); }

  private publish(progress: DownloadProgress) {
    this.activeDownloads.set(progress.modelId, progress);
    this.onProgressCallback?.({ ...progress });
  }
}

export function getPrimaryModel(): ModelInfo | undefined {
  return AvailableModels.find((model) => model.id === PRIMARY_MODEL_ID);
}
