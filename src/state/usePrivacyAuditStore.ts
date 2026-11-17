import { create } from 'zustand';

export type AuditEventType =
  | 'MIC_ACCESS'
  | 'TOOL_EXEC'
  | 'MEMORY_READ'
  | 'NETWORK_BLOCKED'
  | 'SECURITY_VIOLATION'
  | 'APP_NETWORK_ACTIVITY'
  | 'WAKE_WORD'
  | 'VOICE_SESSION';

export interface AuditEvent {
  id: string;
  timestamp: number;
  type: AuditEventType;
  description: string;
  bytesEgress: number | null;
  activityName?: string; // Name of the internal activity (e.g., "Model Download", "Backend Acceleration")
  bytesUsed?: number; // Bytes used for this specific activity
}

export interface AppNetworkActivityRecord {
  activityName: string;
  activityType: 'download' | 'upload' | 'api_call' | 'sync' | 'inference' | 'other';
  description: string;
  bytesUsed: number;
  timestamp: number;
}

interface PrivacyAuditStore {
  totalBytesEgress: number | null;
  egressMeasurementStatus: 'available' | 'unavailable';
  egressMeasurementScope: 'app_uid_since_boot' | null;
  auditEvents: AuditEvent[];
  networkActivityHistory: AppNetworkActivityRecord[];
  logEvent: (
    type: AuditEventType,
    description: string,
    activityName?: string,
    bytesUsed?: number
  ) => void;
  updateNetworkEgress: (bytes: number | null, scope: 'app_uid_since_boot' | null) => void;
  logNetworkActivity: (
    activityName: string,
    activityType: 'download' | 'upload' | 'api_call' | 'sync' | 'inference' | 'other',
    description: string,
    bytesUsed: number
  ) => void;
  getNetworkActivityHistory: () => AppNetworkActivityRecord[];
  getTotalNetworkActivityBytes: () => number;
  clearLogs: () => void;
  exportAuditJson: () => string;
}

export const usePrivacyAuditStore = create<PrivacyAuditStore>((set, get) => ({
  totalBytesEgress: null,
  egressMeasurementStatus: 'unavailable',
  egressMeasurementScope: null,
  auditEvents: [],
  networkActivityHistory: [],

  logEvent: (type, description, activityName, bytesUsed) => {
    const event: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: Date.now(),
      type,
      description,
      bytesEgress: null,
      activityName,
      bytesUsed,
    };
    set((state) => ({ auditEvents: [event, ...state.auditEvents] }));
  },

  updateNetworkEgress: (bytes, scope) =>
    set({
      totalBytesEgress:
        Number.isFinite(bytes) && bytes !== null && bytes >= 0 ? Math.floor(bytes) : null,
      egressMeasurementStatus:
        bytes !== null && scope === 'app_uid_since_boot' ? 'available' : 'unavailable',
      egressMeasurementScope: bytes !== null && scope === 'app_uid_since_boot' ? scope : null,
    }),

  logNetworkActivity: (activityName, activityType, description, bytesUsed) => {
    const now = Date.now();
    const newActivity: AppNetworkActivityRecord = {
      activityName,
      activityType,
      description,
      bytesUsed,
      timestamp: now,
    };
    const event: AuditEvent = {
      id: `aud-${now}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: now,
      type: 'APP_NETWORK_ACTIVITY',
      description,
      bytesEgress: null,
      activityName,
      bytesUsed,
    };
    set((state) => ({
      networkActivityHistory: [newActivity, ...state.networkActivityHistory],
      auditEvents: [event, ...state.auditEvents],
    }));
  },

  getNetworkActivityHistory: () => {
    return [...get().networkActivityHistory].sort((a, b) => b.timestamp - a.timestamp);
  },

  getTotalNetworkActivityBytes: () => {
    return get().networkActivityHistory.reduce((sum, item) => sum + item.bytesUsed, 0);
  },

  clearLogs: () =>
    set({
      auditEvents: [],
      networkActivityHistory: [],
      totalBytesEgress: null,
    }),

  exportAuditJson: () => {
    const state = get();
    const totalActivityBytes = state.networkActivityHistory.reduce(
      (sum, item) => sum + item.bytesUsed,
      0
    );
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalBytesEgress: state.totalBytesEgress,
        totalBytesEgressMB: state.totalBytesEgress
          ? (state.totalBytesEgress / (1024 * 1024)).toFixed(2)
          : null,
        appInternalNetworkActivityBytes: totalActivityBytes,
        appInternalNetworkActivityMB: (totalActivityBytes / (1024 * 1024)).toFixed(2),
        zeroEgressCertified:
          state.totalBytesEgress === 0 &&
          state.egressMeasurementScope === 'app_uid_since_boot' &&
          !state.auditEvents.some(
            (e) => e.type === 'NETWORK_BLOCKED' || e.type === 'SECURITY_VIOLATION'
          ) &&
          !state.networkActivityHistory.some(
            (item) => item.activityType === 'upload' || item.activityType === 'sync'
          ),
        egressMeasurementStatus: state.egressMeasurementStatus,
        egressMeasurementScope: state.egressMeasurementScope,
        networkActivityHistory: state.networkActivityHistory,
        events: state.auditEvents,
      },
      null,
      2
    );
  },
}));
