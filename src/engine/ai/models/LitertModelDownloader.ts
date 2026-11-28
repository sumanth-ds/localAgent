import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import type { LitertModelInfo } from './LitertModelCatalog';
import { LitertModelManager } from './LitertModelManager';

export interface ModelDownloadProgress {
  modelId: string;
  bytesWritten: number;
  totalBytes: number;
  progress: number;
}

export interface ModelValidationResult {
  valid: boolean;
  reason?: string;
  actualBytes?: number;
  actualSha256?: string;
}

export class LitertModelDownloader {
  constructor(private readonly modelManager: LitertModelManager) {}

  async validateLocalModel(model: LitertModelInfo): Promise<ModelValidationResult> {
    if (!model.sha256 || model.sha256 === 'UNVERIFIED_PIN_BEFORE_RELEASE') {
      return { valid: false, reason: 'Model SHA-256 hash is not pinned in catalog' };
    }

    const paths = this.modelManager.getStoragePaths(model);
    const info = await FileSystem.getInfoAsync(paths.modelFilePath);
    if (!info.exists) {
      return { valid: false, reason: 'Model file does not exist' };
    }

    const actualBytes = info.size ?? 0;
    if (model.sizeBytes > 0 && Math.abs(actualBytes - model.sizeBytes) > model.sizeBytes * 0.05) {
      return {
        valid: false,
        reason: `File size mismatch (${actualBytes} vs expected ${model.sizeBytes})`,
        actualBytes,
      };
    }

    const actualSha256 = await this.computeFileSha256(paths.modelFilePath);
    if (actualSha256.toLowerCase() !== model.sha256.toLowerCase()) {
      return {
        valid: false,
        reason: 'SHA-256 checksum mismatch',
        actualBytes,
        actualSha256,
      };
    }

    return { valid: true, actualBytes, actualSha256 };
  }

  async downloadAndInstall(
    model: LitertModelInfo,
    onProgress?: (progress: ModelDownloadProgress) => void
  ): Promise<string> {
    if (!model.sha256 || model.sha256 === 'UNVERIFIED_PIN_BEFORE_RELEASE') {
      throw new Error(`Refusing download for ${model.id}: SHA-256 digest is not pinned`);
    }

    const paths = this.modelManager.getStoragePaths(model);
    const freeBytes = await FileSystem.getFreeDiskStorageAsync();
    const requiredBytes = Math.ceil(model.sizeBytes * 1.25);
    if (freeBytes < requiredBytes) {
      throw new Error(
        `Insufficient storage: ${freeBytes} bytes free, need ${requiredBytes} bytes`
      );
    }

    await FileSystem.makeDirectoryAsync(paths.modelDir, { intermediates: true });
    const tempDir = paths.tempDownloadPath.slice(0, paths.tempDownloadPath.lastIndexOf('/'));
    await FileSystem.makeDirectoryAsync(tempDir, { intermediates: true });

    const resumable = FileSystem.createDownloadResumable(
      model.downloadUrl,
      paths.tempDownloadPath,
      {},
      (data) => {
        if (onProgress && data.totalBytesExpectedToWrite > 0) {
          onProgress({
            modelId: model.id,
            bytesWritten: data.totalBytesWritten,
            totalBytes: data.totalBytesExpectedToWrite,
            progress: data.totalBytesWritten / data.totalBytesExpectedToWrite,
          });
        }
      }
    );

    const downloadResult = await resumable.downloadAsync();
    if (!downloadResult || downloadResult.status < 200 || downloadResult.status >= 300) {
      await FileSystem.deleteAsync(paths.tempDownloadPath, { idempotent: true });
      throw new Error(`Download failed with HTTP status ${downloadResult?.status ?? 'unknown'}`);
    }

    const actualSha256 = await this.computeFileSha256(paths.tempDownloadPath);
    if (actualSha256.toLowerCase() !== model.sha256.toLowerCase()) {
      await FileSystem.deleteAsync(paths.tempDownloadPath, { idempotent: true });
      throw new Error(`Downloaded artifact failed SHA-256 verification for ${model.id}`);
    }

    // Atomic install: remove any stale file and move verified temporary download into modelDir
    await FileSystem.deleteAsync(paths.modelFilePath, { idempotent: true });
    await FileSystem.moveAsync({
      from: paths.tempDownloadPath,
      to: paths.modelFilePath,
    });

    await FileSystem.writeAsStringAsync(
      paths.metadataFilePath,
      JSON.stringify(
        {
          id: model.id,
          version: model.version,
          format: model.format,
          sha256: actualSha256,
          installedAtMs: Date.now(),
        },
        null,
        2
      )
    );

    return paths.modelFilePath;
  }

  private async computeFileSha256(fileUri: string): Promise<string> {
    const contentBase64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, contentBase64, {
      encoding: Crypto.CryptoEncoding.HEX,
    });
  }
}
