import React, { useState } from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { usePrivacyAuditStore, type AppNetworkActivityRecord } from '../../../state/usePrivacyAuditStore';
import { useTheme, SettingsTypography } from '../../../constants/DesignTokens';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import { SettingsRow, SettingsSection } from './SettingsList';
import { SettingsEmptyState, SettingsPageLayout } from './components';
import { getSemanticToneColors } from './themeHelpers';
import { formatBytesToMB, getNetworkActivityMeta } from './network/networkActivityMeta';

interface NetworkActivityHistoryScreenProps {
  onBack: () => void;
}

export const NetworkActivityHistoryScreen: React.FC<NetworkActivityHistoryScreenProps> = ({
  onBack,
}) => {
  const theme = useTheme();
  const rawHistory = usePrivacyAuditStore((state) => state.networkActivityHistory);
  const totalBytesEgress = usePrivacyAuditStore((state) => state.totalBytesEgress);
  const [selectedActivity, setSelectedActivity] = useState<AppNetworkActivityRecord | null>(null);
  const [detailsModalVisible, setDetailsModalVisible] = useState(false);

  const networkHistory = React.useMemo(() => {
    const list = [...rawHistory];
    const loggedSum = list.reduce((sum, item) => sum + item.bytesUsed, 0);
    if (totalBytesEgress && totalBytesEgress > loggedSum) {
      list.push({
        activityName: 'Initial App / System Baseline',
        activityType: 'other',
        description: 'App UID baseline network usage recorded since device boot (OS TrafficStats)',
        bytesUsed: totalBytesEgress - loggedSum,
        timestamp: list.length > 0 ? list[list.length - 1].timestamp : Date.now(),
      });
    }
    return list.sort((a, b) => b.timestamp - a.timestamp);
  }, [rawHistory, totalBytesEgress]);

  const handleActivityPress = (activity: AppNetworkActivityRecord) => {
    setSelectedActivity(activity);
    setDetailsModalVisible(true);
  };

  const totalBytes = networkHistory.reduce((sum, item) => sum + item.bytesUsed, 0);
  const selectedMeta = selectedActivity
    ? getNetworkActivityMeta(selectedActivity.activityType)
    : null;
  const selectedTone = selectedMeta
    ? getSemanticToneColors(theme, selectedMeta.tone)
    : null;

  return (
    <SettingsPageLayout
      title="Network Activity"
      subtitle="This app's internal traffic history"
      onBack={onBack}
    >
      {networkHistory.length === 0 ? (
        <SettingsEmptyState
          icon="wifi"
          title="No network activity recorded yet"
          subtitle="Activities like model downloads and API calls will appear here"
        />
      ) : (
        <>
          <SettingsSection>
            <View style={styles.summaryContent}>
              <View style={styles.summaryCol}>
                <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                  Total Traffic
                </Text>
                <Text style={[styles.summaryValue, { color: theme.accentPrimary }]}>
                  {formatBytesToMB(totalBytes)}
                </Text>
              </View>
              <View style={[styles.summaryDivider, { backgroundColor: theme.border }]} />
              <View style={styles.summaryCol}>
                <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                  Activities
                </Text>
                <Text style={[styles.summaryValue, { color: theme.accentPrimary }]}>
                  {networkHistory.length}
                </Text>
              </View>
            </View>
          </SettingsSection>

          <SettingsSection title="Activity Log">
            {networkHistory.map((item, index) => {
              const meta = getNetworkActivityMeta(item.activityType);
              return (
                <SettingsRow
                  key={`${item.timestamp}-${index}`}
                  icon={meta.icon}
                  title={item.activityName}
                  description={item.description}
                  value={formatBytesToMB(item.bytesUsed)}
                  onPress={() => handleActivityPress(item)}
                  last={index === networkHistory.length - 1}
                />
              );
            })}
          </SettingsSection>
        </>
      )}

      <CustomPopupModal
        visible={detailsModalVisible}
        title={selectedActivity?.activityName || 'Activity'}
        icon={selectedMeta?.icon ?? 'activity'}
        iconColor={selectedTone?.text ?? theme.accentPrimary}
        onDismiss={() => setDetailsModalVisible(false)}
        actions={[
          {
            text: 'Close',
            style: 'primary',
            onPress: () => setDetailsModalVisible(false),
          },
        ]}
      >
        {selectedActivity ? (
          <View style={styles.detailsContent}>
            <DetailRow label="Activity" value={selectedActivity.activityName} theme={theme} />
            <DetailRow label="Type" value={selectedActivity.activityType} theme={theme} />
            <DetailRow
              label="Data Used"
              value={formatBytesToMB(selectedActivity.bytesUsed)}
              theme={theme}
            />
            <DetailRow
              label="Timestamp"
              value={new Date(selectedActivity.timestamp).toLocaleString()}
              theme={theme}
            />
            <DetailRow
              label="Description"
              value={selectedActivity.description}
              theme={theme}
              last
            />
          </View>
        ) : null}
      </CustomPopupModal>
    </SettingsPageLayout>
  );
};

const DetailRow: React.FC<{
  label: string;
  value: string;
  theme: ReturnType<typeof useTheme>;
  last?: boolean;
}> = ({ label, value, theme, last }) => (
  <View
    style={[
      styles.detailRow,
      last ? undefined : { borderBottomColor: theme.border, borderBottomWidth: 1 },
    ]}
  >
    <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{label}</Text>
    <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  summaryContent: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 16,
  },
  summaryCol: {
    alignItems: 'center',
  },
  summaryLabel: {
    ...SettingsTypography.sectionHeader,
    marginBottom: 4,
  },
  summaryValue: {
    ...SettingsTypography.screenTitle,
  },
  summaryDivider: {
    width: 1,
    height: 40,
  },
  detailsContent: {
    marginTop: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  detailLabel: {
    ...SettingsTypography.caption,
    fontWeight: '600',
  },
  detailValue: {
    ...SettingsTypography.caption,
    maxWidth: '60%',
    textAlign: 'right',
  },
});
