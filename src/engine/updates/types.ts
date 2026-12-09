import type { ApkDownloadState } from './releaseUtils';

export interface ApkDownloadJob {
  /** Version being downloaded (used as the job identity). */
  id: string;
  version: string;
  apkName: string;
  downloadUrl: string;
  /** Expected APK size from the GitHub release asset, when available. */
  sizeBytes: number;
  /** System DownloadManager id, or null when the JS fallback is used. */
  downloadId: number | null;
  status: ApkDownloadState;
  bytesDownloaded: number;
  totalBytes: number;
  speedBytesPerSecond: number;
  error?: string;
  localUri?: string;
  /** True while an Android package-install permission prompt is pending. */
  needsInstallPermission?: boolean;
  startedAt: number;
  updatedAt: number;
}

export type ApkInstallOutcome =
  | 'launched'
  | 'permission_required'
  | 'not_ready'
  | 'not_found'
  | 'missing'
  | 'failed'
  | 'unsupported';