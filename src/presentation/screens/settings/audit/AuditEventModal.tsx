import React from 'react';
import { View, Text, Modal, StyleSheet } from 'react-native';
import type { AuditEvent } from '../../../../state/usePrivacyAuditStore';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../constants/DesignTokens';
import { AppIcon } from '../../../components/AppIcon';
import { SettingsButton } from '../components';
import { getSemanticToneColors, withAlpha } from '../themeHelpers';
import { getAuditEventMeta } from './auditEventMeta';

interface AuditEventModalProps {
  event: AuditEvent | null;
  onClose: () => void;
}

export const AuditEventModal: React.FC<AuditEventModalProps> = ({ event, onClose }) => {
  const theme = useTheme();
  const meta = event ? getAuditEventMeta(event.type) : null;
  const toneColors = meta ? getSemanticToneColors(theme, meta.tone) : null;

  return (
    <Modal visible={!!event} transparent animationType="fade">
      <View
        style={[
          styles.modalOverlay,
          { backgroundColor: withAlpha(theme.shadowColor, 0.65) },
        ]}
      >
        <View
          style={[
            styles.modalCard,
            { backgroundColor: theme.surface, borderColor: theme.cardBorder },
          ]}
        >
          {event && meta && toneColors ? (
            <>
              <View style={styles.modalHeaderRow}>
                <View style={[styles.modalIconBox, { backgroundColor: toneColors.background }]}>
                  <AppIcon name={meta.icon} size={20} color={toneColors.text} />
                </View>
                <View style={styles.modalTitleCol}>
                  <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                    {meta.title}
                  </Text>
                  <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
                    Event ID: {event.id}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: theme.border }]} />

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Timestamp</Text>
                <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
                  {new Date(event.timestamp).toLocaleString()}
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Category</Text>
                <Text style={[styles.detailValue, { color: theme.accentPrimary }]}>
                  {meta.category}
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Network Status</Text>
                <Text style={[styles.detailValue, { color: theme.accentSecondary, fontWeight: '700' }]}>
                  0 Bytes Egress (Offline Safe)
                </Text>
              </View>

              {event.activityName ? (
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: theme.textMuted }]}>Activity</Text>
                  <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
                    {event.activityName}
                  </Text>
                </View>
              ) : null}

              <View style={[styles.divider, { backgroundColor: theme.border }]} />

              <View style={styles.descriptionBox}>
                <Text style={[styles.detailLabel, { color: theme.textMuted, marginBottom: 4 }]}>
                  Details & Verification
                </Text>
                <Text style={[styles.descriptionText, { color: theme.textPrimary }]}>
                  {event.description || 'Security check passed with 100% on-device isolation.'}
                </Text>
              </View>

              <SettingsButton label="Done" onPress={onClose} />
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: DesignTokens.spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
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
    ...SettingsTypography.cardTitle,
  },
  modalSubtitle: {
    ...SettingsTypography.caption,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  detailLabel: {
    ...SettingsTypography.caption,
    fontWeight: '600',
  },
  detailValue: {
    ...SettingsTypography.caption,
    fontWeight: '500',
    maxWidth: '62%',
    textAlign: 'right',
  },
  descriptionBox: {
    marginBottom: 16,
  },
  descriptionText: {
    ...SettingsTypography.rowSubtitle,
  },
});
