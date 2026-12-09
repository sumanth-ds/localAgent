import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { AppIcon, type IconName } from '../../../components/AppIcon';
import { useTheme, SettingsTypography } from '../../../../shared/theme';
import { SettingsStatusBadge } from '../components';
import { getSemanticToneColors, type SemanticTone } from '../themeHelpers';

export interface ServiceStatusCardProps {
  icon: IconName;
  tone?: SemanticTone;
  serviceName: string;
  engineName: string;
  hardwareDelegate: string;
  statusText: string;
  statusType: 'ready' | 'standby' | 'active';
  metrics?: string;
  onPress?: () => void;
}

export const ServiceStatusCard: React.FC<ServiceStatusCardProps> = ({
  icon,
  tone = 'primary',
  serviceName,
  engineName,
  hardwareDelegate,
  statusText,
  statusType,
  metrics,
  onPress,
}) => {
  const theme = useTheme();
  const iconToneColors = getSemanticToneColors(theme, tone);
  const badgeTone: SemanticTone =
    statusType === 'ready' ? 'secondary' : statusType === 'active' ? 'primary' : 'neutral';

  return (
    <TouchableOpacity
      activeOpacity={onPress ? 0.7 : 1}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${serviceName}: ${statusText}`}
      style={[
        styles.serviceCard,
        {
          backgroundColor: theme.surface,
          borderColor: theme.cardBorder,
        },
      ]}
    >
      <View style={styles.serviceHeader}>
        <View style={[styles.serviceIconBox, { backgroundColor: iconToneColors.background }]}>
          <AppIcon name={icon} size={18} color={iconToneColors.text} />
        </View>
        <View style={styles.serviceTitleCol}>
          <Text style={[styles.serviceName, { color: theme.textPrimary }]}>{serviceName}</Text>
          <Text style={[styles.engineName, { color: theme.textSecondary }]}>{engineName}</Text>
        </View>
        <SettingsStatusBadge label={statusText} tone={badgeTone} showDot />
      </View>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.serviceFooter}>
        <View style={styles.footerItem}>
          <Text style={[styles.footerLabel, { color: theme.textMuted }]}>Hardware</Text>
          <Text style={[styles.footerValue, { color: theme.accentPrimary }]}>
            {hardwareDelegate}
          </Text>
        </View>
        {metrics ? (
          <View style={[styles.footerItem, { alignItems: 'flex-end' }]}>
            <Text style={[styles.footerLabel, { color: theme.textMuted }]}>Performance</Text>
            <Text style={[styles.footerValue, { color: theme.textSecondary }]}>{metrics}</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  serviceCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  serviceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  serviceIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  serviceName: {
    ...SettingsTypography.rowTitle,
  },
  engineName: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  serviceFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerItem: {
    gap: 2,
  },
  footerLabel: {
    ...SettingsTypography.caption,
  },
  footerValue: {
    ...SettingsTypography.segmentedText,
    fontWeight: '600',
  },
});
