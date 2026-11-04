import React, { useState, useEffect } from 'react';
import { View, StyleSheet, FlatList, Text, TouchableOpacity } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { usePrivacyAuditStore, type AppNetworkActivityRecord } from '../../../state/usePrivacyAuditStore';
import { useTheme } from '../../../constants/DesignTokens';
import { AppIcon } from '../../components/AppIcon';
import { CustomPopupModal } from '../../components/CustomPopupModal';

interface NetworkActivityHistoryScreenProps {
  onBack: () => void;
}

// Convert bytes to MB
const formatBytesToMB = (bytes: number): string => {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
};

// Get icon for activity type
const getActivityIcon = (type: string) => {
  switch (type) {
    case 'download':
      return 'download';
    case 'upload':
      return 'upload';
    case 'api_call':
      return 'globe';
    case 'sync':
      return 'refresh-cw';
    case 'inference':
      return 'zap';
    default:
      return 'activity';
  }
};

// Get activity color
const getActivityColor = (type: string) => {
  switch (type) {
    case 'download':
      return '#3B82F6'; // blue
    case 'upload':
      return '#10B981'; // green
    case 'api_call':
      return '#F59E0B'; // amber
    case 'sync':
      return '#8B5CF6'; // purple
    case 'inference':
      return '#EC4899'; // pink
    default:
      return '#6B7280'; // gray
  }
};

export const NetworkActivityHistoryScreen: React.FC<NetworkActivityHistoryScreenProps> = ({ onBack }) => {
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Network Activity"
        subtitle="This app's internal traffic history"
        onBack={onBack}
      />

      {networkHistory.length === 0 ? (
        <ScrollView contentContainerStyle={styles.emptyContent}>
          <View style={styles.emptyState}>
            <AppIcon name="wifi" size={56} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No network activity recorded yet
            </Text>
            <Text style={[styles.emptySubtext, { color: theme.textMuted }]}>
              Activities like model downloads and API calls will appear here
            </Text>
          </View>
        </ScrollView>
      ) : (
        <>
          {/* Summary Card */}
          <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={styles.summaryContent}>
              <View>
                <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Total Traffic</Text>
                <Text style={[styles.summaryValue, { color: theme.accentPrimary }]}>
                  {formatBytesToMB(totalBytes)}
                </Text>
              </View>
              <View style={styles.summaryDivider} />
              <View>
                <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Activities</Text>
                <Text style={[styles.summaryValue, { color: theme.accentPrimary }]}>
                  {networkHistory.length}
                </Text>
              </View>
            </View>
          </View>

          {/* Activity List */}
          <FlatList
            data={networkHistory}
            keyExtractor={(item, index) => `${item.timestamp}-${index}`}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[
                  styles.activityRow,
                  {
                    backgroundColor: theme.surface,
                    borderBottomColor: theme.cardBorder,
                    borderBottomWidth: index < networkHistory.length - 1 ? 1 : 0,
                  },
                ]}
                onPress={() => handleActivityPress(item)}
                activeOpacity={0.7}
              >
                {/* Icon */}
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: `${getActivityColor(item.activityType)}20` },
                  ]}
                >
                  <AppIcon
                    name={getActivityIcon(item.activityType) as any}
                    size={18}
                    color={getActivityColor(item.activityType)}
                    strokeWidth={1.8}
                  />
                </View>

                {/* Content */}
                <View style={styles.contentColumn}>
                  <Text style={[styles.activityName, { color: theme.textPrimary }]}>
                    {item.activityName}
                  </Text>
                  <Text style={[styles.activityDesc, { color: theme.textSecondary }]}>
                    {item.description}
                  </Text>
                </View>

                {/* Data Info */}
                <View style={styles.dataColumn}>
                  <Text style={[styles.bytesValue, { color: theme.accentPrimary }]}>
                    {formatBytesToMB(item.bytesUsed)}
                  </Text>
                  <Text style={[styles.timeValue, { color: theme.textMuted }]}>
                    {new Date(item.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>

                {/* Chevron */}
                <AppIcon name="chevron-right" size={20} color={theme.textMuted} />
              </TouchableOpacity>
            )}
            contentContainerStyle={styles.listContent}
            scrollEnabled={true}
          />
        </>
      )}

      {/* Activity Details Modal */}
      <CustomPopupModal
        visible={detailsModalVisible}
        title={selectedActivity?.activityName || 'Activity'}
        icon={selectedActivity ? (getActivityIcon(selectedActivity.activityType) as any) : 'activity'}
        iconColor={selectedActivity ? getActivityColor(selectedActivity.activityType) : undefined}
        onDismiss={() => setDetailsModalVisible(false)}
        actions={[
          {
            text: 'Close',
            style: 'primary',
            onPress: () => setDetailsModalVisible(false),
          },
        ]}
      >
        {selectedActivity && (
          <View style={styles.detailsContent}>
            <DetailRow label="Activity" value={selectedActivity.activityName} theme={theme} />
            <DetailRow label="Type" value={selectedActivity.activityType} theme={theme} />
            <DetailRow label="Data Used" value={formatBytesToMB(selectedActivity.bytesUsed)} theme={theme} />
            <DetailRow
              label="Timestamp"
              value={new Date(selectedActivity.timestamp).toLocaleString()}
              theme={theme}
            />
            <DetailRow label="Description" value={selectedActivity.description} theme={theme} last />
          </View>
        )}
      </CustomPopupModal>
    </View>
  );
};

const DetailRow: React.FC<{ label: string; value: string; theme: any; last?: boolean }> = ({
  label,
  value,
  theme,
  last,
}) => (
  <View style={[styles.detailRow, last ? {} : { borderBottomColor: theme.border, borderBottomWidth: 1 }]}>
    <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{label}</Text>
    <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  emptyContent: {
    paddingHorizontal: 16,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 100,
  },
  emptyText: {
    marginTop: 16,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  emptySubtext: {
    marginTop: 8,
    fontSize: 13,
  },
  summaryCard: {
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  summaryContent: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  summaryValue: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  summaryDivider: {
    width: 1,
    height: 40,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 70,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentColumn: {
    flex: 1,
    minWidth: 0,
  },
  activityName: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
    marginBottom: 3,
  },
  activityDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  dataColumn: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 50,
  },
  bytesValue: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  timeValue: {
    fontSize: 11,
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
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '500',
    maxWidth: '60%',
    textAlign: 'right',
  },
});
