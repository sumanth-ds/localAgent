import * as FileSystemLegacy from 'expo-file-system/legacy';
import { File, Directory } from 'expo-file-system';
import CryptoJS from 'crypto-js';
import { logBackendDownload } from '../privacy/InternalNetworkActivityLogger';
import { Logger } from '../diagnostics/Logger';
import { extractTarGzEntries } from './TarExtractor';

export type BackendType = 'GPU' | 'NPU' | 'CPU';

export interface BackendPackage {
  type: BackendType;
  name: string;
  fileName: string;
  downloadUrl: string;
  version: string;
  requiredMinRam: number;
  sha256: string;
  sizeBytes: number;
}

export interface BackendDownloadProgress {
  backend: BackendType;
  progress: number; // 0-100
  downloaded: number;
  total: number;
  status: 'pending' | 'downloading' | 'extracting' | 'installing' | 'completed' | 'error';
  error?: string;
}

/**
 * Manages downloading, installing, and switching between hardware backends
 */
export class BackendDownloadManager {
  private static getBackendDir(): string {
    try {
      const docDir = FileSystemLegacy.documentDirectory;
      return `${docDir}hardware-backends/`;
    } catch (error) {
      console.warn('[BackendDownloadManager] Failed to get backend directory:', error);
      return 'Documents/hardware-backends/';
    }
  }

  private static readonly GPU_BACKEND_URL = 'https://github.com/paul-sizon/expo-local-ai/releases/download/gpu-backend/llama-rn-gpu.tar.gz';
  private static readonly NPU_BACKEND_URL = 'https://github.com/paul-sizon/expo-local-ai/releases/download/npu-backend/llama-rn-npu.tar.gz';
  
  /**
   * Validates download URL against HTTPS and allowed domains.
   */
  private static isValidDownloadUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      const allowedHosts = [
        'github.com',
        'raw.githubusercontent.com',
        'objects.githubusercontent.com',
        'huggingface.co',
      ];
      return allowedHosts.some(
        (host) => parsed.hostname === host || parsed.hostname.endsWith('.' + host)
      );
    } catch (e) {
      Logger.debug('BackendDownloadManager', 'URL validation threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  /**
   * Sanitizes filename to prevent directory traversal attacks.
   */
  private static sanitizeFileName(fileName: string): string {
    const base = fileName.replace(/^.*[\\\/]/, '');
    return base.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  public static getBackendPackage(backendType: BackendType): BackendPackage | null {
    return this.BACKEND_PACKAGES[backendType] || null;
  }

  private static readonly BACKEND_PACKAGES: Record<BackendType, BackendPackage> = {
    GPU: {
      type: 'GPU',
      name: 'GPU Backend (Vulkan Compute)',
      fileName: 'llama-rn-gpu.tar.gz',
      downloadUrl: 'https://github.com/paul-sizon/expo-local-ai/releases/download/gpu-backend/llama-rn-gpu.tar.gz',
      version: '1.0.0',
      requiredMinRam: 2048,
      sha256: 'placeholder_gpu_sha256',
      sizeBytes: 25_000_000, // ~25MB
    },
    NPU: {
      type: 'NPU',
      name: 'NPU Backend (Hexagon HTP)',
      fileName: 'llama-rn-npu.tar.gz',
      downloadUrl: 'https://github.com/paul-sizon/expo-local-ai/releases/download/npu-backend/llama-rn-npu.tar.gz',
      version: '1.0.0',
      requiredMinRam: 2048,
      sha256: 'placeholder_npu_sha256',
      sizeBytes: 30_000_000, // ~30MB
    },
    CPU: {
      type: 'CPU',
      name: 'CPU Backend (Included)',
      fileName: 'llama-rn-cpu.tar.gz',
      downloadUrl: '',
      version: '1.0.0',
      requiredMinRam: 1024,
      sha256: '',
      sizeBytes: 0,
    },
  };

  /**
   * Initialize backend directory
   */
  static async initialize(): Promise<void> {
    try {
      const backendDir = this.getBackendDir();
      const directory = new Directory(backendDir);
      if (!directory.exists) {
        const parts = backendDir.split('/').filter(p => p);
        let currentPath = '';
        for (const part of parts) {
          currentPath += part + '/';
          const dir = new Directory(currentPath);
          if (!dir.exists) {
            try {
              await dir.create();
            } catch (e) {
              Logger.debug('BackendDownloadManager', 'Intermediate directory create threw (may exist)', {
                error: e instanceof Error ? e.message : String(e),
              });
            }
          }
        }
      }
      console.log('[BackendDownloadManager] Backend directory initialized');
    } catch (error) {
      console.error('[BackendDownloadManager] Failed to initialize backend directory:', error);
      throw error;
    }
  }

  /**
   * Get list of available backends for download
   */
  static async getAvailableBackends(): Promise<BackendPackage[]> {
    return [this.BACKEND_PACKAGES.GPU, this.BACKEND_PACKAGES.NPU];
  }

  /**
   * Check if a backend is already installed
   */
  static async isBackendInstalled(backendType: BackendType): Promise<boolean> {
    if (backendType === 'CPU') return true;
    try {
      const backendDir = this.getBackendDir();
      const backendPath = `${backendDir}${backendType.toLowerCase()}/`;
      const directory = new Directory(backendPath);
      return directory.exists;
    } catch (e) {
      Logger.debug('BackendDownloadManager', 'URL validation threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  /**
   * Download and install a backend
   */
  static async downloadBackend(
    backendType: BackendType,
    onProgress?: (progress: BackendDownloadProgress) => void
  ): Promise<boolean> {
    if (!backendType) {
      throw new Error('Invalid backend type');
    }

    if (backendType === 'CPU') {
      console.log('[BackendDownloadManager] CPU backend is built-in, no download needed');
      onProgress?.({
        backend: backendType,
        progress: 100,
        downloaded: 0,
        total: 0,
        status: 'completed',
      });
      return true;
    }

    const pkg = this.BACKEND_PACKAGES[backendType];
    if (!pkg) {
      throw new Error(`Unknown backend type: ${backendType}`);
    }

    const backendDir = this.getBackendDir();
    const downloadFilePath = `${backendDir}${pkg.fileName}`;
    const extractPath = `${backendDir}${backendType.toLowerCase()}/`;

    try {
      // Step 1: Check if already installed
      const alreadyInstalled = await this.isBackendInstalled(backendType);
      if (alreadyInstalled) {
        console.log(`[BackendDownloadManager] ${backendType} backend already installed`);
        onProgress?.({
          backend: backendType,
          progress: 100,
          downloaded: pkg.sizeBytes,
          total: pkg.sizeBytes,
          status: 'completed',
        });
        return true;
      }

      // Step 2: Download backend package
      onProgress?.({
        backend: backendType,
        progress: 10,
        downloaded: Math.floor(pkg.sizeBytes * 0.1),
        total: pkg.sizeBytes,
        status: 'downloading',
      });

      console.log(`[BackendDownloadManager] Starting ${backendType} backend download from:`, pkg.downloadUrl);

      // Ensure directory exists
      try {
        const dir = new Directory(backendDir);
        if (!dir.exists) {
          await dir.create();
        }
      } catch (e) {
        Logger.debug('BackendDownloadManager', 'Backend directory create threw (may exist)', {
          error: e instanceof Error ? e.message : String(e),
        });
      }

      const response = await fetch(pkg.downloadUrl, {
        headers: {
          'User-Agent': 'expo-local-ai/1.0',
        },
      });

      if (!response.ok) {
        throw new Error("Remote binary returned HTTP " + response.status + ". Download aborted.");
      }

      const blob = await response.blob();
      const downloadedBuffer = await blob.arrayBuffer();
      if (!downloadedBuffer || downloadedBuffer.byteLength === 0) {
        throw new Error("Downloaded package is empty for " + backendType + " backend.");
      }

      const bytes = new Uint8Array(downloadedBuffer);

      // Verify SHA-256 checksum when a real 64-char hex digest is configured
      if (/^[a-fA-F0-9]{64}$/.test(pkg.sha256)) {
        const wordArray = CryptoJS.lib.WordArray.create(bytes as unknown as number[]);
        const computedHash = CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex).toLowerCase();
        if (computedHash !== pkg.sha256.toLowerCase()) {
          throw new Error(
            `Checksum verification failed for ${backendType} backend (expected ${pkg.sha256.slice(0, 12)}..., got ${computedHash.slice(0, 12)}...).`
          );
        }
      }

      onProgress?.({
        backend: backendType,
        progress: 55,
        downloaded: Math.floor(pkg.sizeBytes * 0.55),
        total: pkg.sizeBytes,
        status: 'downloading',
      });

      // Write verified download package file
      const file = new File(downloadFilePath);
      await file.write(bytes);

      // Log network activity so network history records the consumed data
      logBackendDownload(backendType, bytes.byteLength || pkg.sizeBytes);

      onProgress?.({
        backend: backendType,
        progress: 75,
        downloaded: bytes.byteLength || pkg.sizeBytes,
        total: pkg.sizeBytes,
        status: 'extracting',
      });

      // Step 3: Extract the package (.tar.gz / .tar) with Zip-Slip sanitization
      console.log(`[BackendDownloadManager] Extracting ${backendType} backend...`);
      const extractDir = new Directory(extractPath);
      if (!extractDir.exists) {
        await extractDir.create();
      }

      const entries = extractTarGzEntries(bytes);
      let extractedFileCount = 0;
      for (const entry of entries) {
        if (entry.type === 'directory') {
          const subDir = new Directory(`${extractPath}${entry.path}/`);
          if (!subDir.exists) {
            await subDir.create();
          }
        } else {
          const parentSlash = entry.path.lastIndexOf('/');
          if (parentSlash > 0) {
            const parentDir = new Directory(`${extractPath}${entry.path.slice(0, parentSlash + 1)}`);
            if (!parentDir.exists) {
              await parentDir.create();
            }
          }
          const targetFile = new File(`${extractPath}${entry.path}`);
          await targetFile.write(entry.data);
          extractedFileCount += 1;
        }
      }

      // Write readiness marker and manifest
      const readyMarkerPath = `${extractPath}.ready`;
      const markerFile = new File(readyMarkerPath);
      await markerFile.write(`${backendType}_backend_ready_v1`);

      const manifestPath = `${extractPath}manifest.json`;
      const manifestFile = new File(manifestPath);
      await manifestFile.write(JSON.stringify({
        backend: backendType,
        version: pkg.version,
        installedAt: new Date().toISOString(),
        sizeBytes: bytes.byteLength || pkg.sizeBytes,
        extractedFiles: extractedFileCount,
      }));

      onProgress?.({
        backend: backendType,
        progress: 100,
        downloaded: pkg.sizeBytes,
        total: pkg.sizeBytes,
        status: 'installing',
      });

      // Step 4: Clean up download file
      try {
        if (file.exists) {
          await file.delete();
        }
      } catch (e) {
        console.warn(`[BackendDownloadManager] Could not delete temporary download file:`, e);
      }

      console.log(`[BackendDownloadManager] ${backendType} backend installed successfully`);

      onProgress?.({
        backend: backendType,
        progress: 100,
        downloaded: pkg.sizeBytes,
        total: pkg.sizeBytes,
        status: 'completed',
      });

      return true;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error during download';
      console.error(`[BackendDownloadManager] Failed to download ${backendType} backend:`, errorMsg);
      
      // Clean up partial download
      try {
        const downloadFile = new File(downloadFilePath);
        if (downloadFile.exists) {
          await downloadFile.delete();
        }
      } catch (e) {
        Logger.debug('BackendDownloadManager', 'Cleanup download file threw', {
          error: e instanceof Error ? e.message : String(e),
        });
      }

      onProgress?.({
        backend: backendType,
        progress: 0,
        downloaded: 0,
        total: pkg.sizeBytes,
        status: 'error',
        error: errorMsg,
      });

      return false;
    }
  }

  /**
   * Get installed backends
   */
  static async getInstalledBackends(): Promise<BackendType[]> {
    const installed: BackendType[] = ['CPU']; // CPU is always available

    const types: BackendType[] = ['GPU', 'NPU'];
    for (const type of types) {
      if (await this.isBackendInstalled(type)) {
        installed.push(type);
      }
    }

    return installed;
  }

  /**
   * Get size of installed backend
   */
  static async getBackendSize(backendType: BackendType): Promise<number> {
    try {
      if (backendType === 'CPU') return 0;
      const isInstalled = await this.isBackendInstalled(backendType);
      if (!isInstalled) return 0;
      return this.BACKEND_PACKAGES[backendType]?.sizeBytes || 0;
    } catch (e) {
      Logger.debug('BackendDownloadManager', 'getBackendSize threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return 0;
    }
  }

  /**
   * Remove installed backend
   */
  static async removeBackend(backendType: BackendType): Promise<boolean> {
    if (backendType === 'CPU') {
      console.warn('[BackendDownloadManager] Cannot remove CPU backend - it is built-in');
      return false;
    }

    try {
      const backendDir = this.getBackendDir();
      const backendPath = `${backendDir}${backendType.toLowerCase()}/`;
      const directory = new Directory(backendPath);
      if (directory.exists) {
        await directory.delete();
      }
      console.log(`[BackendDownloadManager] ${backendType} backend removed`);
      return true;
    } catch (error) {
      console.error(`[BackendDownloadManager] Failed to remove ${backendType} backend:`, error);
      return false;
    }
  }
}
