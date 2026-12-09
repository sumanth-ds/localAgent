import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon, CustomPopupModal, type IconName } from '../../../shared/ui';
import { useHardwareBackends } from '../../../features/settings/hooks/useHardwareBackends';
import { SettingsTypography } from '../../../constants/DesignTokens';
import {
  SettingsPageLayout,
  SettingsProgressBar,
  SettingsSegmentedControl,
  type SegmentedOption,
} from './components';

interface BackendDownloadScreenProps {
  onBack: () => void;
}

const ACCEL_OPTIONS: readonly SegmentedOption<'AUTO' | 'GPU' | 'NPU' | 'CPU'>[] = [
  { value: 'AUTO', label: 'Auto' },
  { value: 'GPU', label: 'GPU' },
  { value: 'NPU', label: 'NPU' },
  { value: 'CPU', label: 'CPU' },
];

export const BackendDownloadScreen: React.FC<BackendDownloadScreenProps> = ({ onBack }) => {
  const {
    theme,
    userPreference,
    backendName,
    installedBackends,
    downloading,
    progress,
    backendSizes,
    loading,
    hasGpu,
    popupModal,
    closePopup,
    handleDownload,
    handleRemove,
    handlePreferenceChange,
    formatBytes,
  } = useHardwareBackends();

  if (loading) {
    return (
      <SettingsPageLayout
        title="Hardware Backends"
        subtitle="Download GPU/NPU acceleration"
        onBack={onBack}
        scrollable={false}
      >
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.accentPrimary} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
            Loading backends...
          </Text>
        </View>
      </SettingsPageLayout>
    );
  }

  return (
    <SettingsPageLayout
      title="Hardware Backends"
      subtitle="Download GPU/NPU acceleration"
      onBack={onBack}
    >
      {/* Acceleration Mode */}
      <SettingsSection title="Acceleration Mode">
        <View style={styles.accelCard}>
          <View style={styles.accelHeader}>
            <View style={[styles.accelIconBox, { backgroundColor: theme.activeTabBg }]}>
              <AppIcon name="zap" size={20} color={theme.accentPrimary} />
            </View>
            <View style={styles.accelHeaderInfo}>
              <Text style={[styles.accelTitle, { color: theme.textPrimary }]}>
                Inference Engine
              </Text>
              <Text style={[styles.accelActiveSubtitle, { color: theme.textSecondary }]}>
                Active:{' '}
                <Text style={{ color: theme.accentPrimary, fontWeight: '700' }}>{backendName}</Text>
              </Text>
            </View>
          </View>

          <SettingsSegmentedControl
            options={ACCEL_OPTIONS}
            value={userPreference}
            onChange={handlePreferenceChange}
          />
        </View>
      </SettingsSection>

      {/* CPU Backend - Always Available */}
      <SettingsSection title="Installed Backends">
        <SettingsRow
          icon="cpu"
          title="CPU Backend (Included)"
          description="ARM NEON vector instructions · Compatible with all devices"
          value="Built-in"
          last
        />
      </SettingsSection>

      {/* GPU Backend */}
      <SettingsSection title="GPU Acceleration (Vulkan Compute)">
        <SettingsRow
          icon="zap"
          title="Adreno / Mali / PowerVR"
          description={
            hasGpu
              ? 'GPU offload for 2-5x faster inference · Compatible with device'
              : "Limited or uncertain GPU support on this device's chipset"
          }
          value={
            installedBackends.includes('GPU')
              ? `${formatBytes(backendSizes.GPU)}`
              : hasGpu
              ? 'Compatible'
              : 'Not supported'
          }
          right={
            downloading === 'GPU' ? (
              <ActivityIndicator size="small" color={theme.accentPrimary} />
            ) : installedBackends.includes('GPU') ? (
              <Text style={[styles.installed, { color: theme.accentSecondary }]}>✓ Installed</Text>
            ) : (
              <Text style={[styles.available, { color: theme.textMuted }]}>⬇ ~25 MB</Text>
            )
          }
        />
        {downloading === 'GPU' && progress ? (
          <View style={styles.progressSection}>
            <SettingsProgressBar
              progress={progress.progress}
              label={`${progress.status} · ${progress.progress}%`}
            />
          </View>
        ) : null}
        <SettingsRow
          title={installedBackends.includes('GPU') && downloading !== 'GPU' ? 'Remove' : 'Download'}
          onPress={() => {
            if (installedBackends.includes('GPU') && downloading !== 'GPU') {
              handleRemove('GPU');
            } else if (downloading !== 'GPU') {
              handleDownload('GPU');
            }
          }}
          last
        />
      </SettingsSection>

      {/* NPU Backend */}
      <SettingsSection title="NPU Acceleration (Hexagon HTP)">
        <SettingsRow
          icon="zap"
          title="Qualcomm Snapdragon"
          description="Hexagon NPU for 5-10x faster inference"
          value={installedBackends.includes('NPU') ? `${formatBytes(backendSizes.NPU)}` : 'Available'}
          right={
            downloading === 'NPU' ? (
              <ActivityIndicator size="small" color={theme.accentPrimary} />
            ) : installedBackends.includes('NPU') ? (
              <Text style={[styles.installed, { color: theme.accentSecondary }]}>✓ Installed</Text>
            ) : (
              <Text style={[styles.available, { color: theme.textMuted }]}>⬇ ~30 MB</Text>
            )
          }
        />
        {downloading === 'NPU' && progress ? (
          <View style={styles.progressSection}>
            <SettingsProgressBar
              progress={progress.progress}
              label={`${progress.status} · ${progress.progress}%`}
            />
          </View>
        ) : null}
        <SettingsRow
          title={installedBackends.includes('NPU') && downloading !== 'NPU' ? 'Remove' : 'Download'}
          onPress={() => {
            if (installedBackends.includes('NPU') && downloading !== 'NPU') {
              handleRemove('NPU');
            } else if (downloading !== 'NPU') {
              handleDownload('NPU');
            }
          }}
          last
        />
      </SettingsSection>

      {/* Info */}
      <SettingsSection title="After Download">
        <Text style={[styles.infoText, { color: theme.textSecondary }]}>
          • Backends become available automatically{'\n'}
          • Restart the app to load new backends{'\n'}
          • Check "Active acceleration" in AI Model settings{'\n'}
          • GPU/NPU will be used automatically
        </Text>
      </SettingsSection>

      <CustomPopupModal
        visible={popupModal.visible}
        title={popupModal.title}
        message={popupModal.message}
        icon={popupModal.icon as IconName}
        iconColor={popupModal.iconColor}
        actions={popupModal.actions}
        onDismiss={closePopup}
      />
    </SettingsPageLayout>
  );
};

const styles = StyleSheet.create({
  accelCard: {
    padding: 14,
  },
  accelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  accelIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  accelHeaderInfo: {
    flex: 1,
  },
  accelTitle: {
    ...SettingsTypography.cardTitle,
    marginBottom: 2,
  },
  accelActiveSubtitle: {
    ...SettingsTypography.segmentedText,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 12,
  },
  installed: {
    ...SettingsTypography.actionText,
  },
  available: {
    ...SettingsTypography.actionText,
  },
  progressSection: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  infoText: {
    ...SettingsTypography.rowSubtitle,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
