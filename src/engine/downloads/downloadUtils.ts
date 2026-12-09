import type { DownloadProgressView, DownloadStatus } from './types';

const ACTIVE_STATUSES: DownloadStatus[] = ['queued', 'downloading', 'verifying', 'installing'];
const TERMINAL_STATUSES: DownloadStatus[] = ['completed', 'failed', 'cancelled'];
const KNOWN_STATUSES: DownloadStatus[] = [
  'queued',
  'downloading',
  'paused',
  'verifying',
  'installing',
  'completed',
  'failed',
  'cancelled',
];

export function normalizeDownloadStatus(value: unknown): DownloadStatus {
  return typeof value === 'string' && KNOWN_STATUSES.includes(value as DownloadStatus)
    ? (value as DownloadStatus)
    : 'queued';
}

export function isDownloadActive(status: DownloadStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export function isDownloadTerminal(status: DownloadStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function mapNativeStatus(status: string): DownloadStatus {
  switch (status) {
    case 'pending':
    case 'queued':
      return 'queued';
    case 'running':
    case 'downloading':
      return 'downloading';
    case 'paused':
      return 'paused';
    case 'successful':
    case 'completed':
      return 'completed';
    case 'cancelled':
      return 'cancelled';
    case 'failed':
    case 'unknown':
    default:
      return 'failed';
  }
}

export function calculatePercentage(downloaded: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  if (!Number.isFinite(downloaded) || downloaded <= 0) return 0;
  return Math.min(100, Math.max(0, (downloaded / total) * 100));
}

export function formatDownloadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatDownloadSpeed(bytesPerSecond?: number): string {
  if (!Number.isFinite(bytesPerSecond) || !bytesPerSecond || bytesPerSecond <= 0) return '';
  return `${formatDownloadBytes(bytesPerSecond)}/s`;
}

export function getDownloadStatusLabel(
  status: DownloadStatus,
  options: { verificationProgress?: number } = {}
): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'downloading':
      return 'Downloading';
    case 'paused':
      return 'Paused';
    case 'verifying':
      return options.verificationProgress !== undefined
        ? `Verifying ${Math.round(options.verificationProgress)}%`
        : 'Verifying';
    case 'installing':
      return 'Installing';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return '';
  }
}

/** Combines several per-file jobs into one row-friendly progress summary. */
export function aggregateDownloadProgress(jobs: DownloadProgressView[]): DownloadProgressView {
  if (jobs.length === 0) {
    return { status: 'queued', bytesDownloaded: 0, totalBytes: 0 };
  }

  const bytesDownloaded = jobs.reduce((sum, job) => sum + Math.max(0, job.bytesDownloaded || 0), 0);
  const totalBytes = jobs.reduce((sum, job) => sum + Math.max(0, job.totalBytes || 0), 0);
  const verificationBytes = jobs.reduce(
    (sum, job) => sum + Math.max(0, job.verificationBytes || 0),
    0
  );
  const verificationTotalBytes = jobs.reduce(
    (sum, job) => sum + Math.max(0, job.verificationTotalBytes || 0),
    0
  );
  const speedBytesPerSecond = jobs.reduce(
    (sum, job) => sum + Math.max(0, job.speedBytesPerSecond || 0),
    0
  );
  const failed = jobs.find((job) => job.status === 'failed');
  const verifying = jobs.find((job) => job.status === 'verifying');
  const installing = jobs.find((job) => job.status === 'installing');
  const paused = jobs.find((job) => job.status === 'paused');
  const completed = jobs.every((job) => job.status === 'completed');

  let status: DownloadStatus = 'downloading';
  if (failed) status = 'failed';
  else if (installing) status = 'installing';
  else if (verifying) status = 'verifying';
  else if (paused) status = 'paused';
  else if (completed) status = 'completed';
  else if (jobs.some((job) => job.status === 'downloading')) status = 'downloading';
  else status = 'queued';

  return {
    status,
    bytesDownloaded: status === 'completed' ? totalBytes : bytesDownloaded,
    totalBytes,
    speedBytesPerSecond,
    error: failed?.error,
    verificationBytes: verificationBytes > 0 ? verificationBytes : undefined,
    verificationTotalBytes: verificationTotalBytes > 0 ? verificationTotalBytes : undefined,
  };
}
