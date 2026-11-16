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

// NOTE: In strict local-first zero-egress architecture, cloud sync, remote inference,
// and background file uploads are disallowed by policy. Only genuine local download activities
// (models, acceleration libraries) or user-configured BYOK endpoints are tracked.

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
