import React, { useState, useMemo } from 'react';
import { View, StyleSheet, Text, Share } from 'react-native';
import { SettingsRow, SettingsSection } from './SettingsList';
import { usePrivacyAuditStore, type AuditEvent } from '../../../state/usePrivacyAuditStore';
import { useTheme, SettingsTypography } from '../../../shared/theme';
import { AppIcon } from '../../components/AppIcon';
import {
  SettingsPageLayout,
  SettingsSegmentedControl,
  SettingsStatusBadge,
} from './components';
import { getSemanticToneColors } from './themeHelpers';
import {
  AUDIT_FILTER_OPTIONS,
  buildAuditSummaryReport,
  getAuditEventMeta,
  type AuditFilterCategory,
} from './audit/auditEventMeta';
import { AuditEventModal } from './audit/AuditEventModal';
import { Logger } from '../../../engine/diagnostics/Logger';

interface AuditLogSettingsScreenProps {
  onBack: () => void;
}

export const AuditLogSettingsScreen: React.FC<AuditLogSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { auditEvents, totalBytesEgress, clearLogs } = usePrivacyAuditStore();

  const [selectedCategory, setSelectedCategory] = useState<AuditFilterCategory>('ALL');
  const [activeEvent, setActiveEvent] = useState<AuditEvent | null>(null);
  const [clearedNotice, setClearedNotice] = useState(false);

  const filteredEvents = useMemo(() => {
    if (selectedCategory === 'ALL') return auditEvents;
    return auditEvents.filter((ev) => getAuditEventMeta(ev.type).category === selectedCategory);
  }, [auditEvents, selectedCategory]);

  const handleShareReport = async () => {
    try {
      await Share.share({
        message: buildAuditSummaryReport(auditEvents, totalBytesEgress),
        title: 'Offline Assistant Privacy Log',
      });
    } catch (e) {
      Logger.debug('AuditLogSettingsScreen', 'Share.share audit report threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      // Ignored
    }
  };

  const handleClear = () => {
    clearLogs();
    setClearedNotice(true);
    setTimeout(() => setClearedNotice(false), 3000);
  };

  const secondaryTone = getSemanticToneColors(theme, 'secondary');

  return (
    <SettingsPageLayout
      title="Audit Log"
      subtitle="Review security events and privacy activity"
      onBack={onBack}
    >
      {/* Privacy Status Banner */}
      <SettingsSection>
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <View style={[styles.shieldIconBox, { backgroundColor: secondaryTone.background }]}>
              <AppIcon name="shield" size={20} color={secondaryTone.text} />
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
              <Text style={[styles.statValue, { color: theme.accentSecondary }]}>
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

      {/* Category Filter */}
      <View style={styles.filterWrapper}>
        <SettingsSegmentedControl
          options={AUDIT_FILTER_OPTIONS}
          value={selectedCategory}
          onChange={setSelectedCategory}
        />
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
            const meta = getAuditEventMeta(event.type);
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
                right={<SettingsStatusBadge label={meta.statusLabel} tone={meta.tone} />}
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
        <View
          style={[
            styles.toast,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}
        >
          <AppIcon name="check" size={16} color={theme.accentSecondary} />
          <Text style={[styles.toastText, { color: theme.textPrimary }]}>
            Audit activity cleared
          </Text>
        </View>
      ) : null}

      <AuditEventModal event={activeEvent} onClose={() => setActiveEvent(null)} />
    </SettingsPageLayout>
  );
};

const styles = StyleSheet.create({
  summaryCard: {
    padding: 14,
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
    ...SettingsTypography.cardTitle,
  },
  summarySubtitle: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  summaryStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statCol: {
    gap: 2,
  },
  statLabel: {
    ...SettingsTypography.caption,
  },
  statValue: {
    ...SettingsTypography.rowValueActive,
  },
  filterWrapper: {
    marginBottom: 16,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  toastText: {
    ...SettingsTypography.actionText,
  },
});
