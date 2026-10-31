import { create } from 'zustand';

export type AuditEventType =
  | 'MIC_ACCESS'
  | 'TOOL_EXEC'
  | 'MEMORY_READ'
  | 'NETWORK_BLOCKED'
  | 'SECURITY_VIOLATION';

export interface AuditEvent {
  id: string;
  timestamp: number;
  type: AuditEventType;
  description: string;
  bytesEgress: number | null;
}

interface PrivacyAuditStore {
  totalBytesEgress: number | null;
  auditEvents: AuditEvent[];
  logEvent: (type: AuditEventType, description: string) => void;
  clearLogs: () => void;
  exportAuditJson: () => string;
}

export const usePrivacyAuditStore = create<PrivacyAuditStore>((set, get) => ({
  totalBytesEgress: null,
  auditEvents: [],

  logEvent: (type, description) => {
    const event: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: Date.now(),
      type,
      description,
      bytesEgress: null,
    };
    set((state) => ({ auditEvents: [event, ...state.auditEvents] }));
  },

  clearLogs: () => set({ auditEvents: [] }),

  exportAuditJson: () => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalBytesEgress: get().totalBytesEgress,
        zeroEgressCertified: false,
        egressMeasurementStatus: 'unavailable',
        events: get().auditEvents,
      },
      null,
      2
    );
  },
}));
