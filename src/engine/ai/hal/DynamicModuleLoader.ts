import type { BackendType } from '../BackendDownloadManager';
import { ChipsetHardwareDetector } from './ChipsetHardwareDetector';

export interface DynamicModuleStatus {
  recommendedBackend: BackendType;
  isBackendInstalled: boolean;
  downloadRequired: boolean;
  estimatedDownloadSizeBytes: number;
}

/**
 * Ensures minimal APK distribution size by orchestrating on-demand dynamic loading
 * of heavy native acceleration libraries (QNN, NeuroPilot, OpenCL) based on device chipset.
 */
export class DynamicModuleLoader {
  /**
   * Evaluates device chipset and determines if dynamic native libraries need to be fetched.
   */
  static async evaluateDeviceModuleStatus(): Promise<DynamicModuleStatus> {
    const hw = await ChipsetHardwareDetector.scanDeviceHardware();
    let targetBackend: BackendType = 'CPU';

    if (hw.hasHexagonNpu || hw.hasMediaTekNeuroPilot) {
      targetBackend = 'NPU';
    } else if (hw.hasOpenClGpu || hw.hasVulkanGpu) {
      targetBackend = 'GPU';
    }

    if (targetBackend === 'CPU') {
      return {
        recommendedBackend: 'CPU',
        isBackendInstalled: true, // Baseline CPU runtime is bundled
        downloadRequired: false,
        estimatedDownloadSizeBytes: 0,
      };
    }

    let isInstalled = false;
    let sizeBytes = 25_000_000;

    try {
      const { BackendDownloadManager } = await import('../BackendDownloadManager');
      isInstalled = await BackendDownloadManager.isBackendInstalled(targetBackend);
      const pkg = BackendDownloadManager.getBackendPackage(targetBackend);
      if (pkg?.sizeBytes) {
        sizeBytes = pkg.sizeBytes;
      }
    } catch {
      // Test environment fallback
      isInstalled = false;
    }

    return {
      recommendedBackend: targetBackend,
      isBackendInstalled: isInstalled,
      downloadRequired: !isInstalled,
      estimatedDownloadSizeBytes: sizeBytes,
    };
  }

  /**
   * Downloads and installs the dynamic runtime library package for the current device's hardware.
   */
  static async loadOrInstallAccelerator(
    onProgress?: (progress: number, status: string) => void
  ): Promise<boolean> {
    const status = await this.evaluateDeviceModuleStatus();
    if (!status.downloadRequired) {
      return true;
    }

    console.log(`[DynamicModuleLoader] Fetching dynamic accelerator package for ${status.recommendedBackend}...`);
    try {
      const { BackendDownloadManager } = await import('../BackendDownloadManager');
      return await BackendDownloadManager.downloadBackend(
        status.recommendedBackend,
        (p) => {
          if (onProgress) {
            onProgress(p.progress, p.status);
          }
        }
      );
    } catch {
      return false;
    }
  }
}
