import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';

/**
 * Log internal network activities of THIS app (downloads, API calls, syncs, etc.)
 * DO NOT use this for tracking external apps - only for THIS app's internal activities
 */

/**
 * Log model download activity
 */
export function logModelDownload(modelName: string, bytesDownloaded: number): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    `Model: ${modelName}`,
    'download',
    `Downloaded AI model (${modelName})`,
    bytesDownloaded
  );
}

/**
 * Log backend download activity
 */
export function logBackendDownload(backendType: 'GPU' | 'NPU', bytesDownloaded: number): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    `Backend: ${backendType}`,
    'download',
    `Downloaded ${backendType} hardware acceleration backend`,
    bytesDownloaded
  );
}

/**
 * Log memory sync/upload activity
 */
export function logMemorySync(bytesUsed: number): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    'Memory Sync',
    'sync',
    'Synchronized saved memories with encryption',
    bytesUsed
  );
}

/**
 * Log API call activity
 */
export function logAPICall(apiName: string, bytesUsed: number): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    `API: ${apiName}`,
    'api_call',
    `Made API request to ${apiName}`,
    bytesUsed
  );
}

/**
 * Log inference activity (if using cloud or remote inference)
 */
export function logInferenceCall(modelName: string, bytesUsed: number): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    `Inference: ${modelName}`,
    'inference',
    `Ran inference with ${modelName} model`,
    bytesUsed
  );
}

/**
 * Log file upload activity
 */
export function logFileUpload(fileName: string, bytesUsed: number): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    `Upload: ${fileName}`,
    'upload',
    `Uploaded file (${fileName})`,
    bytesUsed
  );
}

/**
 * Log generic app activity
 */
export function logAppActivity(
  activityName: string,
  type: 'download' | 'upload' | 'api_call' | 'sync' | 'inference' | 'other',
  description: string,
  bytesUsed: number
): void {
  usePrivacyAuditStore.getState().logNetworkActivity(
    activityName,
    type,
    description,
    bytesUsed
  );
}
