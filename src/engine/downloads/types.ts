/**
 * Shared download model used by every on-device asset downloader (LLM models,
 * speech models, and future settings assets).
 */

export type DownloadKind = 'llm-model' | 'speech-model' | 'backend' | 'other';

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'installing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadRequest {
  /** Stable identity, e.g. `llm-model:qwen2.5-0.5b-instruct-q4_k_m`. */
  id: string;
  kind: DownloadKind;
  url: string;
  /** File name only. The native service sanitizes it before writing. */
  fileName: string;
  /** Directory below app files storage, e.g. `models` or `speech-models/.tmp/id`. */
  relativeDirectory: string;
  title: string;
  description?: string;
  expectedBytes?: number;
  /** Whether the download should be constrained to unmetered (Wi-Fi) networks. */
  requiresUnmetered?: boolean;
  /** Persisted with the job so screens/installers can recover after a restart. */
  metadata?: Record<string, unknown>;
}

export interface DownloadJob {
  id: string;
  kind: DownloadKind;
  url: string;
  fileName: string;
  relativeDirectory: string;
  title: string;
  description?: string;
  status: DownloadStatus;
  bytesDownloaded: number;
  totalBytes: number;
  /** Expected size from the catalog request, retained across restarts. */
  expectedBytes?: number;
  /** Constrained to unmetered network */
  requiresUnmetered?: boolean;
  speedBytesPerSecond: number;
  error?: string;
  /** `file://` URI once the native/fallback transfer has completed. */
  localUri?: string;
  /** Native transfer id, or null when the JS fallback owns the transfer. */
  nativeId: string | null;
  /** Bytes hashed while the owning manager verifies a completed file. */
  verificationBytes?: number;
  verificationTotalBytes?: number;
  /** Set by the owning manager after install/verification succeeds. */
  finalized?: boolean;
  metadata?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface DownloadProgressView {
  status: DownloadStatus;
  bytesDownloaded: number;
  totalBytes: number;
  speedBytesPerSecond?: number;
  error?: string;
  verificationBytes?: number;
  verificationTotalBytes?: number;
}
