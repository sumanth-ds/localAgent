import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon, CustomPopupModal } from '../../../shared/ui';
import { useHardwareBackends } from '../../../features/settings';
import { SettingsTypography } from '../../../constants/DesignTokens';

interface BackendDownloadScreenProps {
  onBack: () => void;
}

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
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <SettingsHeader title="Hardware Backends" subtitle="Download GPU/NPU acceleration" onBack={onBack} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.accentPrimary} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>Loading backends...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Hardware Backends" subtitle="Download GPU/NPU acceleration" onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Acceleration Mode */}
        <SettingsSection title="Acceleration Mode">
          <View style={[styles.accelCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={styles.accelHeader}>
              <View style={[styles.accelIconBox, { backgroundColor: `${theme.accentPrimary}15` }]}>
                <AppIcon name="zap" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.accelHeaderInfo}>
                <Text style={[styles.accelTitle, { color: theme.textPrimary }]}>Inference Engine</Text>
                <Text style={[styles.accelActiveSubtitle, { color: theme.textSecondary }]}>
                  Active: <Text style={{ color: theme.accentPrimary, fontWeight: '700' }}>{backendName}</Text>
                </Text>
              </View>
            </View>

            {/* Segmented Selector */}
            <View style={[styles.segmentedContainer, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
              {(['AUTO', 'GPU', 'NPU', 'CPU'] as const).map((pref) => {
                const isSelected = userPreference === pref;
                return (
                  <TouchableOpacity
                    key={pref}
                    onPress={() => handlePreferenceChange(pref)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.segmentedButton,
                      isSelected && [
                        styles.segmentedButtonActive,
                        { backgroundColor: theme.accentPrimary },
                      ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentedButtonText,
                        { color: isSelected ? theme.primaryActionText : theme.textSecondary },
                        isSelected && { fontWeight: '700' },
                      ]}
                    >
                      {pref === 'AUTO' ? 'Auto' : pref}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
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
            value={installedBackends.includes('GPU') ? `${formatBytes(backendSizes.GPU)}` : hasGpu ? 'Compatible' : 'Not supported'}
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
          {downloading === 'GPU' && progress && (
            <View style={styles.progressSection}>
              <View style={[styles.progressBar, { backgroundColor: theme.isDark ? '#374151' : '#E5E7EB' }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(progress.progress, 100)}%`,
                      backgroundColor: theme.accentPrimary,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                {progress.status} · {progress.progress}%
              </Text>
            </View>
          )}
          <View style={styles.buttonRow}>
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
          </View>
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
          {downloading === 'NPU' && progress && (
            <View style={styles.progressSection}>
              <View style={[styles.progressBar, { backgroundColor: theme.isDark ? '#374151' : '#E5E7EB' }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(progress.progress, 100)}%`,
                      backgroundColor: theme.accentPrimary,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                {progress.status} · {progress.progress}%
              </Text>
            </View>
          )}
          <View style={styles.buttonRow}>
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
          </View>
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
      </ScrollView>

      {/* Shared Custom Popup Modal */}
      <CustomPopupModal
        visible={popupModal.visible}
        title={popupModal.title}
        message={popupModal.message}
        icon={popupModal.icon as any}
        iconColor={popupModal.iconColor}
        actions={popupModal.actions}
        onDismiss={closePopup}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingBottom: 40,
  },
  accelCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 4,
  },
  accelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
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
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  segmentedButton: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  segmentedButtonActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentedButtonText: {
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
  progressBar: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressText: {
    ...SettingsTypography.caption,
  },
  buttonRow: {
    marginTop: 8,
  },
  infoText: {
    ...SettingsTypography.rowSubtitle,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
