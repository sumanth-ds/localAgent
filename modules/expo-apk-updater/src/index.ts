import { requireNativeModule } from 'expo-modules-core';
import type { ExpoApkUpdaterModuleContract } from './ExpoApkUpdater.types';

export * from './ExpoApkUpdater.types';

/**
 * Android-only bridge to the system DownloadManager. `null` on unsupported
 * platforms (or in environments where the native module was not linked), which
 * lets the JS layer fall back to a foreground download.
 */
let NativeApkUpdater: ExpoApkUpdaterModuleContract | null = null;

try {
  NativeApkUpdater = requireNativeModule<ExpoApkUpdaterModuleContract>('ExpoApkUpdater');
} catch {
  NativeApkUpdater = null;
}

export default NativeApkUpdater;