import { create } from 'zustand';

export interface AuditEvent {
  id: string;
  timestamp: number;
  type: 'MIC_ACCESS' | 'TOOL_EXEC' | 'MEMORY_READ' | 'NETWORK_BLOCKED';
  description: string;
  bytesEgress: number; // Always 0
}

interface PrivacyAuditStore {
  totalBytesEgress: number;
  auditEvents: AuditEvent[];
  logEvent: (type: AuditEvent['type'], description: string) => void;
  clearLogs: () => void;
}

export const usePrivacyAuditStore = create<PrivacyAuditStore>((set) => ({
  totalBytesEgress: 0,
  auditEvents: [
    {
      id: 'aud-1',
      timestamp: Date.now() - 300000,
      type: 'MIC_ACCESS',
      description: 'Microphone opened locally via AudioRecord (16kHz PCM)',
      bytesEgress: 0,
    },
    {
      id: 'aud-2',
      timestamp: Date.now() - 150000,
      type: 'MEMORY_READ',
      description: 'Retrieved 2 memory facts from local SQLite store',
      bytesEgress: 0,
    },
    {
      id: 'aud-3',
      timestamp: Date.now() - 60000,
      type: 'TOOL_EXEC',
      description: 'Executed local tool: get_battery (Read-Only Tier 1)',
      bytesEgress: 0,
    },
  ],

  logEvent: (type, description) => {
    const event: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: Date.now(),
      type,
      description,
      bytesEgress: 0,
    };
    set((state) => ({ auditEvents: [event, ...state.auditEvents] }));
  },

  clearLogs: () => set({ auditEvents: [] }),
}));
