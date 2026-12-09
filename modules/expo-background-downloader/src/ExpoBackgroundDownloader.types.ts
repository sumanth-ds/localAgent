export type NativeDownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'unknown';

export interface NativeDownloadSnapshot {
  id: string;
  status: NativeDownloadStatus;
  bytesDownloaded: number;
  totalBytes: number;
  localUri: string | null;
  error: string | null;
}

export interface ExpoBackgroundDownloaderModuleContract {
  isSupported(): Promise<boolean>;
  enqueue(
    id: string,
    url: string,
    fileName: string,
    relativeDirectory: string,
    title: string,
    description: string,
    expectedBytes: number
  ): Promise<string>;
  enqueueWorkManager(
    id: string,
    url: string,
    fileName: string,
    relativeDirectory: string,
    title: string,
    description: string,
    expectedBytes: number,
    requiresUnmetered?: boolean
  ): Promise<string>;
  query(id: string): Promise<NativeDownloadSnapshot>;
  list(): Promise<NativeDownloadSnapshot[]>;
  pause(id: string): Promise<boolean>;
  resume(id: string): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  remove(id: string): Promise<boolean>;
}
