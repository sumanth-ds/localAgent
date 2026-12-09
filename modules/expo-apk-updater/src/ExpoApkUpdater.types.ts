export type NativeApkDownloadStatus =
  | 'pending'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'unknown';

export interface NativeApkDownloadSnapshot {
  downloadId: number;
  status: NativeApkDownloadStatus;
  bytesDownloaded: number;
  totalBytes: number;
  reason: string | null;
  localUri: string | null;
  fileName: string | null;
  canInstall: boolean;
}

export type NativeApkInstallResult =
  | 'launched'
  | 'permission_required'
  | 'not_ready'
  | 'not_found'
  | 'missing'
  | 'failed';

export interface ExpoApkUpdaterModuleContract {
  isSupported(): Promise<boolean>;
  enqueue(url: string, fileName: string, title: string, description: string): Promise<number>;
  query(downloadId: number): Promise<NativeApkDownloadSnapshot>;
  cancel(downloadId: number): Promise<boolean>;
  install(downloadId: number): Promise<NativeApkInstallResult>;
  canInstallPackages(): Promise<boolean>;
  openInstallPermissionSettings(): Promise<boolean>;
}