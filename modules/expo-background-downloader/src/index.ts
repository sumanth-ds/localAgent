import { requireNativeModule } from 'expo-modules-core';
import type { ExpoBackgroundDownloaderModuleContract } from './ExpoBackgroundDownloader.types';

export * from './ExpoBackgroundDownloader.types';

/**
 * Android-only foreground download queue. `null` on unsupported platforms or
 * when the native module has not been linked, which lets the JS layer fall back
 * to a foreground `DownloadResumable`.
 */
let NativeBackgroundDownloader: ExpoBackgroundDownloaderModuleContract | null = null;

try {
  NativeBackgroundDownloader =
    requireNativeModule<ExpoBackgroundDownloaderModuleContract>('ExpoBackgroundDownloader');
} catch {
  NativeBackgroundDownloader = null;
}

export default NativeBackgroundDownloader;
