import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsHeader } from '../../../presentation/screens/settings/SettingsHeader';
import { SettingsSection } from '../../../presentation/screens/settings/SettingsList';
import { SettingsScrollView } from '../../../presentation/screens/settings/SettingsScrollView';

interface ModelManagerScreenProps {
  onBack: () => void;
}

interface ModelCatalogEntry {
  id: string;
  displayName: string;
  languages: string[];
  sizeBytes: number;
}

type InstallState = 'not_installed' | 'downloading' | 'installed';

const STATIC_MODELS: ModelCatalogEntry[] = [
  {
    id: 'sherpa-zipformer-en-20m-int8',
    displayName: 'English — Zipformer 20M (INT8)',
    languages: ['en-US', 'en-IN'],
    sizeBytes: 35_000_000,
  },
  {
    id: 'sherpa-zipformer-hi-int8',
    displayName: 'Hindi — Zipformer (INT8)',
    languages: ['hi-IN'],
    sizeBytes: 42_000_000,
  },
  {
    id: 'sherpa-zipformer-te-int8',
    displayName: 'Telugu — Zipformer (INT8)',
    languages: ['te-IN'],
    sizeBytes: 44_000_000,
  },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) {
    return `${Math.round(bytes / 1_000_000)} MB`;
  }
  if (bytes >= 1_000) {
    return `${Math.round(bytes / 1_000)} KB`;
  }
  return `${bytes} B`;
}

export const ModelManagerScreen: React.FC<ModelManagerScreenProps> = ({ onBack }) => {
  const theme = useTheme();

  // In a real implementation, install states would come from a store or service.
  // Using local state with a static "not_installed" default as a placeholder.
  const [installStates] = React.useState<Record<string, InstallState>>(
    Object.fromEntries(STATIC_MODELS.map((m) => [m.id, 'not_installed'])),
  );

  const handleDownload = (model: ModelCatalogEntry) => {
    Alert.alert(
      'Model Download',
      'Model download will be available in the next release.',
      [{ text: 'OK' }],
    );
  };

  const handleDelete = (model: ModelCatalogEntry) => {
    Alert.alert(
      'Delete Model',
      'Model delete will be available in the next release.',
      [{ text: 'OK' }],
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Model Manager"
        subtitle="Download offline speech recognition models"
        onBack={onBack}
      />

      <SettingsScrollView>
        <SettingsSection title="Available Models">
          {STATIC_MODELS.map((model) => {
            const state: InstallState = installStates[model.id] ?? 'not_installed';
            const isInstalled = state === 'installed';
            const isDownloading = state === 'downloading';

            return (
              <View
                key={model.id}
                style={[
                  styles.modelCard,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.cardBorder,
                  },
                ]}
              >
                {/* Header row */}
                <View style={styles.modelHeader}>
                  <View style={styles.modelInfo}>
                    <Text style={[styles.modelName, { color: theme.textPrimary }]}>
                      {model.displayName}
                    </Text>
                    <Text style={[styles.modelMeta, { color: theme.textMuted }]}>
                      {formatBytes(model.sizeBytes)} · {model.languages.join(', ')}
                    </Text>
                  </View>

                  {/* Install state badge */}
                  <View
                    style={[
                      styles.stateBadge,
                      {
                        backgroundColor: isInstalled
                          ? 'rgba(34,197,94,0.12)'
                          : isDownloading
                          ? 'rgba(245,158,11,0.12)'
                          : theme.activeTabBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stateBadgeText,
                        {
                          color: isInstalled
                            ? '#22c55e'
                            : isDownloading
                            ? '#f59e0b'
                            : theme.textMuted,
                        },
                      ]}
                    >
                      {isInstalled
                        ? 'Installed'
                        : isDownloading
                        ? 'Downloading…'
                        : 'Not Installed'}
                    </Text>
                  </View>
                </View>

                {/* Action buttons row */}
                <View style={[styles.actionsRow, { borderTopColor: theme.border }]}>
                  {!isInstalled ? (
                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: theme.activeTabBg,
                          borderColor: theme.border,
                          opacity: isDownloading ? 0.5 : 1,
                        },
                      ]}
                      onPress={() => handleDownload(model)}
                      disabled={isDownloading}
                      accessibilityRole="button"
                      accessibilityLabel={`Download ${model.displayName}`}
                    >
                      <Text style={[styles.actionBtnText, { color: theme.accentPrimary }]}>
                        ↓ Download
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {isInstalled ? (
                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: 'rgba(239,68,68,0.08)',
                          borderColor: 'rgba(239,68,68,0.3)',
                        },
                      ]}
                      onPress={() => handleDelete(model)}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${model.displayName}`}
                    >
                      <Text style={[styles.actionBtnText, { color: theme.accentDanger }]}>
                        🗑 Delete
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })}
        </SettingsSection>

        <SettingsSection title="About">
          <View
            style={[
              styles.infoCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <Text style={[styles.infoText, { color: theme.textSecondary }]}>
              Offline models run entirely on-device for private, internet-free speech recognition.
              INT8-quantized models offer the best balance of accuracy and storage size.
            </Text>
          </View>
        </SettingsSection>
      </SettingsScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  modelCard: {
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 10,
    overflow: 'hidden',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  modelHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
    gap: 12,
  },
  modelInfo: {
    flex: 1,
  },
  modelName: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  modelMeta: {
    fontSize: 12,
    lineHeight: 17,
  },
  stateBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  stateBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  actionsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  actionBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  infoCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
