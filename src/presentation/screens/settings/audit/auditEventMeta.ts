import type { AuditEventType, AuditEvent } from '../../../../state/usePrivacyAuditStore';
import type { IconName } from '../../../components/AppIcon';
import type { SemanticTone } from '../themeHelpers';

export type AuditFilterCategory = 'ALL' | 'VOICE' | 'TOOLS' | 'MEMORY' | 'SECURITY';

export interface AuditEventMeta {
  title: string;
  category: AuditFilterCategory;
  icon: IconName;
  tone: SemanticTone;
  statusLabel: string;
}

export const AUDIT_FILTER_OPTIONS: readonly { value: AuditFilterCategory; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'VOICE', label: 'Voice' },
  { value: 'TOOLS', label: 'Actions' },
  { value: 'MEMORY', label: 'Memory' },
  { value: 'SECURITY', label: 'Security' },
];

/**
 * Maps an audit event type to a display title, category, icon, and semantic tone.
 */
export function getAuditEventMeta(type: AuditEventType): AuditEventMeta {
  switch (type) {
    case 'MIC_ACCESS':
      return {
        title: 'Microphone Session',
        category: 'VOICE',
        icon: 'mic',
        tone: 'secondary',
        statusLabel: 'Local Audio',
      };
    case 'VOICE_SESSION':
      return {
        title: 'Voice Conversation',
        category: 'VOICE',
        icon: 'mic',
        tone: 'primary',
        statusLabel: 'Completed',
      };
    case 'WAKE_WORD':
      return {
        title: 'Wake-Word Detected',
        category: 'VOICE',
        icon: 'zap',
        tone: 'warning',
        statusLabel: 'Triggered',
      };
    case 'TOOL_EXEC':
      return {
        title: 'Device Action Executed',
        category: 'TOOLS',
        icon: 'zap',
        tone: 'primary',
        statusLabel: 'Local Exec',
      };
    case 'MEMORY_READ':
      return {
        title: 'Memory Vault Read',
        category: 'MEMORY',
        icon: 'database',
        tone: 'primary',
        statusLabel: 'Encrypted',
      };
    case 'NETWORK_BLOCKED':
      return {
        title: 'Network Egress Blocked',
        category: 'SECURITY',
        icon: 'shield',
        tone: 'secondary',
        statusLabel: 'Air-Gap Safe',
      };
    case 'SECURITY_VIOLATION':
      return {
        title: 'Security Policy Check',
        category: 'SECURITY',
        icon: 'alert',
        tone: 'danger',
        statusLabel: 'Enforced',
      };
    default:
      return {
        title: 'Privacy Verification',
        category: 'ALL',
        icon: 'shield',
        tone: 'neutral',
        statusLabel: 'Verified',
      };
  }
}

/**
 * Formats a human-readable privacy & audit report for sharing.
 */
export function buildAuditSummaryReport(
  auditEvents: AuditEvent[],
  totalBytesEgress: number | null
): string {
  const summaryLines = [
    'PRIVACY & AUDIT SUMMARY',
    `Generated: ${new Date().toLocaleString()}`,
    `Network Egress: ${totalBytesEgress === null ? '0 bytes (Offline)' : `${totalBytesEgress} bytes`}`,
    `Total Logged Events: ${auditEvents.length}`,
    '----------------------------------------',
    ...auditEvents.slice(0, 50).map((ev) => {
      const meta = getAuditEventMeta(ev.type);
      const time = new Date(ev.timestamp).toLocaleTimeString();
      return `[${time}] ${meta.title}: ${ev.description || 'Verified'}`;
    }),
  ];
  return summaryLines.join('\n');
}
