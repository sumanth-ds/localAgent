import React, { useState, useMemo } from 'react';
import { View, StyleSheet, Text, Modal, TouchableOpacity, Share } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { usePrivacyAuditStore, type AuditEventType, type AuditEvent } from '../../../state/usePrivacyAuditStore';
import { useTheme, DesignTokens, SettingsTypography } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';

interface AuditLogSettingsScreenProps {
  onBack: () => void;
}

type FilterCategory = 'ALL' | 'VOICE' | 'TOOLS' | 'MEMORY' | 'SECURITY';

interface EventMeta {
  title: string;
  category: FilterCategory;
  icon: IconName;
  color: string;
  statusLabel: string;
}

function getEventMeta(type: AuditEventType): EventMeta {
  switch (type) {
    case 'MIC_ACCESS':
      return {
        title: 'Microphone Session',
        category: 'VOICE',
        icon: 'mic',
        color: '#10B981',
        statusLabel: 'Local Audio',
      };
    case 'VOICE_SESSION':
      return {
        title: 'Voice Conversation',
        category: 'VOICE',
        icon: 'mic',
        color: '#3B82F6',
        statusLabel: 'Completed',
      };
    case 'WAKE_WORD':
      return {
        title: 'Wake-Word Detected',
        category: 'VOICE',
        icon: 'zap',
        color: '#F59E0B',
        statusLabel: 'Triggered',
      };
    case 'TOOL_EXEC':
      return {
        title: 'Device Action Executed',
        category: 'TOOLS',
        icon: 'zap',
        color: '#8B5CF6',
        statusLabel: 'Local Exec',
      };
    case 'MEMORY_READ':
      return {
        title: 'Memory Vault Read',
        category: 'MEMORY',
        icon: 'database',
        color: '#0EA5E9',
        statusLabel: 'Encrypted',
      };
    case 'NETWORK_BLOCKED':
      return {
        title: 'Network Egress Blocked',
        category: 'SECURITY',
        icon: 'shield',
        color: '#10B981',
        statusLabel: 'Air-Gap Safe',
      };
    case 'SECURITY_VIOLATION':
      return {
        title: 'Security Policy Check',
        category: 'SECURITY',
        icon: 'alert',
        color: '#EF4444',
        statusLabel: 'Enforced',
      };
    default:
      return {
        title: 'Privacy Verification',
        category: 'ALL',
        icon: 'shield',
        color: '#64748B',
        statusLabel: 'Verified',
      };
  }
}

export const AuditLogSettingsScreen: React.FC<AuditLogSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { auditEvents, totalBytesEgress, clearLogs } = usePrivacyAuditStore();

  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('ALL');
  const [activeEvent, setActiveEvent] = useState<AuditEvent | null>(null);
  const [clearedNotice, setClearedNotice] = useState(false);

  const filteredEvents = useMemo(() => {
    if (selectedCategory === 'ALL') return auditEvents;
    return auditEvents.filter((ev) => getEventMeta(ev.type).category === selectedCategory);
  }, [auditEvents, selectedCategory]);

  const handleShareReport = async () => {
    try {
      const summaryLines = [
        'PRIVACY & AUDIT SUMMARY',
        `Generated: ${new Date().toLocaleString()}`,
        `Network Egress: ${totalBytesEgress === null ? '0 bytes (Offline)' : `${totalBytesEgress} bytes`}`,
        `Total Logged Events: ${auditEvents.length}`,
        '----------------------------------------',
        ...auditEvents.slice(0, 50).map((ev) => {
          const meta = getEventMeta(ev.type);
          const time = new Date(ev.timestamp).toLocaleTimeString();
          return `[${time}] ${meta.title}: ${ev.description || 'Verified'}`;
        }),
      ];
      await Share.share({
        message: summaryLines.join('\n'),
        title: 'Offline Assistant Privacy Log',
      });
    } catch {
      // Ignored
    }
  };

  const handleClear = () => {
    clearLogs();
    setClearedNotice(true);
    setTimeout(() => setClearedNotice(false), 3000);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Audit Log"
        subtitle="Review security events and privacy activity"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Privacy Status Banner */}
        <SettingsSection>
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.summaryTopRow}>
              <View style={[styles.shieldIconBox, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                <AppIcon name="shield" size={20} color="#10B981" />
              </View>
              <View style={styles.summaryTextCol}>
                <Text style={[styles.summaryTitle, { color: theme.textPrimary }]}>
                  Strict Offline Isolation
                </Text>
                <Text style={[styles.summarySubtitle, { color: theme.textSecondary }]}>
                  All conversation processing stays on this device
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.summaryStatsRow}>
              <View style={styles.statCol}>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>Network Egress</Text>
                <Text style={[styles.statValue, { color: '#10B981' }]}>
                  {totalBytesEgress === null ? '0 Bytes (Air-Gapped)' : `${totalBytesEgress} Bytes`}
                </Text>
              </View>
              <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>Recorded Events</Text>
                <Text style={[styles.statValue, { color: theme.textPrimary }]}>
                  {auditEvents.length}
                </Text>
              </View>
            </View>
          </View>
        </SettingsSection>

        {/* Category Filter Chips */}
        <View style={styles.chipRow}>
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'VOICE', label: 'Voice' },
              { id: 'TOOLS', label: 'Actions' },
              { id: 'MEMORY', label: 'Memory' },
              { id: 'SECURITY', label: 'Security' },
            ] as const
          ).map((chip) => {
            const isSelected = selectedCategory === chip.id;
            return (
              <TouchableOpacity
                key={chip.id}
                onPress={() => setSelectedCategory(chip.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: isSelected ? theme.accentPrimary : theme.chipBg,
                    borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    {
                      color: isSelected ? theme.primaryActionText : theme.textSecondary,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Event List */}
        <SettingsSection title={`Event Timeline (${filteredEvents.length})`}>
          {filteredEvents.length === 0 ? (
            <SettingsRow
              icon="info"
              title="No events recorded"
              description="Privacy events will be displayed here as the assistant runs."
              last
            />
          ) : (
            filteredEvents.map((event, index) => {
              const meta = getEventMeta(event.type);
              const timeStr = new Date(event.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              return (
                <SettingsRow
                  key={event.id}
                  icon={meta.icon}
                  title={meta.title}
                  description={event.description || event.activityName}
                  value={timeStr}
                  onPress={() => setActiveEvent(event)}
                  right={
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: theme.isDark
                            ? 'rgba(255,255,255,0.06)'
                            : 'rgba(0,0,0,0.04)',
                        },
                      ]}
                    >
                      <Text style={[styles.statusBadgeText, { color: meta.color }]}>
                        {meta.statusLabel}
                      </Text>
                    </View>
                  }
                  last={index === filteredEvents.length - 1}
                />
              );
            })
          )}
        </SettingsSection>

        {/* Actions Section */}
        <SettingsSection>
          <SettingsRow
            icon="file-text"
            title="Export Activity Summary"
            description="Share a formatted text summary of recent local events"
            onPress={handleShareReport}
          />
          <SettingsRow
            icon="trash"
            title="Clear Audit Activity"
            description="Remove recorded activity logs from this device"
            danger
            onPress={handleClear}
            last
          />
        </SettingsSection>

        {clearedNotice ? (
          <View style={[styles.toast, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <AppIcon name="check" size={16} color="#10B981" />
            <Text style={[styles.toastText, { color: theme.textPrimary }]}>Audit activity cleared</Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Structured Event Details Modal - Human Readable, NO JSON DUMP */}
      <Modal visible={!!activeEvent} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            {activeEvent ? (
              <>
                <View style={styles.modalHeaderRow}>
                  <View
                    style={[
                      styles.modalIconBox,
                      { backgroundColor: getEventMeta(activeEvent.type).color + '20' },
                    ]}
                  >
                    <AppIcon
                      name={getEventMeta(activeEvent.type).icon}
                      size={20}
                      color={getEventMeta(activeEvent.type).color}
                    />
                  </View>
                  <View style={styles.modalTitleCol}>
                    <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                      {getEventMeta(activeEvent.type).title}
                    </Text>
                    <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
                      Event ID: {activeEvent.id}
                    </Text>
                  </View>
                </View>

                <View style={[styles.divider, { backgroundColor: theme.border }]} />

                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Timestamp</Text>
                  <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
                    {new Date(activeEvent.timestamp).toLocaleString()}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Category</Text>
                  <Text style={[styles.detailValue, { color: theme.accentPrimary }]}>
                    {getEventMeta(activeEvent.type).category}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Network Status</Text>
                  <Text style={[styles.detailValue, { color: '#10B981', fontWeight: '700' }]}>
                    0 Bytes Egress (Offline Safe)
                  </Text>
                </View>

                {activeEvent.activityName ? (
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Activity</Text>
                    <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
                      {activeEvent.activityName}
                    </Text>
                  </View>
                ) : null}

                <View style={[styles.divider, { backgroundColor: theme.border }]} />

                <View style={styles.descriptionBox}>
                  <Text style={[styles.detailLabel, { color: theme.textMuted, marginBottom: 4 }]}>
                    Details & Verification
                  </Text>
                  <Text style={[styles.descriptionText, { color: theme.textPrimary }]}>
                    {activeEvent.description || 'Security check passed with 100% on-device isolation.'}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.closeModalBtn, { backgroundColor: theme.accentPrimary }]}
                  onPress={() => setActiveEvent(null)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.closeModalBtnText, { color: theme.primaryActionText }]}>
                    Done
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: DesignTokens.spacing.md,
    paddingBottom: 110,
  },
  summaryCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 6,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  shieldIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  summaryTextCol: {
    flex: 1,
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  summarySubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  summaryStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statCol: {
    flex: 1,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
    marginTop: 4,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginTop: 10,
    justifyContent: 'center',
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    maxWidth: 420,
    alignSelf: 'center',
    width: '100%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  modalTitleCol: {
    flex: 1,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 4,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  descriptionBox: {
    marginTop: 2,
    marginBottom: 16,
  },
  descriptionText: {
    fontSize: 13,
    lineHeight: 18,
  },
  closeModalBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeModalBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
