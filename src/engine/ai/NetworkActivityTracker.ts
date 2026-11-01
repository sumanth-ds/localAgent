import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';

export interface NetworkTrafficStatsResult {
  supported: boolean;
  rxBytes: number | null;
  txBytes: number | null;
  totalBytes: number | null;
  scope: 'app_uid_since_boot' | 'unavailable' | string;
}

/**
 * Initializes network activity tracking by fetching initial stats from the native module
 * and updating the privacy audit store. This should be called once at app startup.
 */
export async function initializeNetworkActivityTracking(): Promise<void> {
  if (!ExpoAgentTools?.getNetworkTrafficStats) {
    console.debug('[NetworkActivityTracker] Native module unavailable, skipping initialization');
    return;
  }

  try {
    const statsJson = ExpoAgentTools.getNetworkTrafficStats();
    const stats = typeof statsJson === 'string' ? JSON.parse(statsJson) : statsJson;

    // Validate the response
    if (!stats || typeof stats !== 'object') {
      console.warn('[NetworkActivityTracker] Invalid stats response:', stats);
      return;
    }

    const result: NetworkTrafficStatsResult = {
      supported: stats.supported === true,
      rxBytes: typeof stats.rxBytes === 'number' ? stats.rxBytes : null,
      txBytes: typeof stats.txBytes === 'number' ? stats.txBytes : null,
      totalBytes: typeof stats.totalBytes === 'number' ? stats.totalBytes : null,
      scope: stats.scope || 'unavailable',
    };

    // Update the store with the fetched stats
    if (result.supported && result.totalBytes !== null && result.totalBytes >= 0) {
      const audit = usePrivacyAuditStore.getState();
      audit.updateNetworkEgress(result.txBytes, 'app_uid_since_boot');
      console.debug('[NetworkActivityTracker] Network stats initialized:', {
        txBytes: result.txBytes,
        rxBytes: result.rxBytes,
        totalBytes: result.totalBytes,
      });
    } else {
      console.debug('[NetworkActivityTracker] Network stats not supported on this device');
    }
  } catch (error) {
    console.warn('[NetworkActivityTracker] Failed to initialize network stats:', error);
  }
}

/**
 * Periodically updates network activity stats. Call this function at intervals
 * to keep the network statistics up to date.
 */
export async function updateNetworkActivityStats(): Promise<void> {
  if (!ExpoAgentTools?.getNetworkTrafficStats) {
    return;
  }

  try {
    const statsJson = ExpoAgentTools.getNetworkTrafficStats();
    const stats = typeof statsJson === 'string' ? JSON.parse(statsJson) : statsJson;

    if (!stats || typeof stats !== 'object') {
      return;
    }

    const txBytes = typeof stats.txBytes === 'number' ? stats.txBytes : null;
    const scope = stats.supported === true ? 'app_uid_since_boot' : null;

    if (txBytes !== null && txBytes >= 0) {
      const audit = usePrivacyAuditStore.getState();
      audit.updateNetworkEgress(txBytes, scope as 'app_uid_since_boot' | null);
    }
  } catch (error) {
    console.warn('[NetworkActivityTracker] Failed to update network stats:', error);
  }
}
