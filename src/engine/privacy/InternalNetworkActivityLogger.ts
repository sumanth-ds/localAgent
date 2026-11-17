import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { PrivacyNetworkGuard, type NetworkOperation } from './PrivacyNetworkGuard';

/**
 * Log internal network activities of THIS app (downloads, API calls, updates).
 * DO NOT use this for tracking external apps - only for THIS app's internal activities.
 */

/**
 * Log model download activity
 */
export function logModelDownload(modelName: string, bytesDownloaded: number): void {
  PrivacyNetworkGuard.getInstance().assertEgressPermitted('MODEL_DOWNLOAD');
  usePrivacyAuditStore
    .getState()
    .logNetworkActivity(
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
  PrivacyNetworkGuard.getInstance().assertEgressPermitted('ACCELERATION_DOWNLOAD');
  usePrivacyAuditStore
    .getState()
    .logNetworkActivity(
      `Backend: ${backendType}`,
      'download',
      `Downloaded ${backendType} hardware acceleration backend`,
      bytesDownloaded
    );
}

/**
 * Log app update check activity
 */
export function logAppUpdateCheck(bytesUsed: number): void {
  PrivacyNetworkGuard.getInstance().assertEgressPermitted('APP_UPDATE_CHECK');
  usePrivacyAuditStore
    .getState()
    .logNetworkActivity(
      'App Update Check',
      'api_call',
      'Checked GitHub releases for application update',
      bytesUsed
    );
}

// NOTE: In strict local-first zero-egress architecture, cloud sync, remote inference,
// and background file uploads are disallowed by policy. Only genuine local download activities
// (models, acceleration libraries) or user-configured BYOK endpoints are permitted.

/**
 * Log generic app activity with PrivacyNetworkGuard enforcement.
 */
export function logAppActivity(
  activityName: string,
  type: 'download' | 'upload' | 'api_call' | 'sync' | 'inference' | 'other',
  description: string,
  bytesUsed: number
): void {
  let requiredOp: NetworkOperation;
  if (type === 'download') {
    requiredOp = 'MODEL_DOWNLOAD';
  } else if (type === 'inference') {
    requiredOp = 'BYOK_CLOUD_FALLBACK';
  } else if (type === 'api_call') {
    requiredOp = activityName.toLowerCase().includes('update') ? 'APP_UPDATE_CHECK' : 'TELEMETRY';
  } else if (type === 'upload') {
    requiredOp = 'TELEMETRY';
  } else if (type === 'sync') {
    requiredOp = 'MEMORY_SYNC';
  } else {
    requiredOp = 'UNKNOWN';
  }

  const validation = PrivacyNetworkGuard.getInstance().validateEgress(requiredOp, undefined, {
    activityName,
    type,
    description,
    bytesUsed,
  });

  if (!validation.allowed) {
    return;
  }

  usePrivacyAuditStore.getState().logNetworkActivity(activityName, type, description, bytesUsed);
}
