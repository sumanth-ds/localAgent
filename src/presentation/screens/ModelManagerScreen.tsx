import React, { useEffect, useState } from 'react';
import { Alert, View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useModelStore } from '../../state/useModelStore';
import { ModelDownloader, type DownloadProgress } from '../../engine/ai/ModelDownloader';
import { DesignTokens, useTheme, Typography } from '../../constants/DesignTokens';
import type { ModelInfo } from '../../constants/ModelCatalog';
import { ScreenHeader } from '../components/ScreenHeader';

const downloader = new ModelDownloader();

export const ModelManagerScreen: React.FC = () => {
  const theme = useTheme();
  const { models, activeModelId, setActiveModel } = useModelStore();
  const [downloadStates, setDownloadStates] = useState<Record<string, DownloadProgress>>({});
  const [installedModels, setInstalledModels] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    void Promise.all(
      models.map(async (model) => [model.id, await downloader.isModelInstalled(model.id)] as const)
    ).then((statuses) => {
      if (active) setInstalledModels(Object.fromEntries(statuses));
    }).catch((error) => {
      console.warn('[ModelManagerScreen] Could not inspect installed models:', error);
      Alert.alert('Model status unavailable', 'Could not check which models are installed.');
    });
    return () => {
      active = false;
    };
  }, [models]);

  const handleDownload = async (modelId: string) => {
    downloader.setProgressCallback((prog) => {
      setDownloadStates((prev) => ({ ...prev, [prog.modelId]: prog }));
    });

    try {
      await downloader.downloadModel(modelId);
      setInstalledModels((prev) => ({ ...prev, [modelId]: true }));
      setActiveModel(modelId);
    } catch (e: any) {
      console.warn('[ModelManagerScreen] Model download failed:', e);
      Alert.alert('Model download failed', e instanceof Error ? e.message : 'Could not download the model.');
    }
  };

  const renderItem = ({ item }: { item: ModelInfo }) => {
    const isActive = item.id === activeModelId;
    const isInstalled = !!installedModels[item.id];
    const progress = downloadStates[item.id];
    const isDownloading = progress?.status === 'downloading' || progress?.status === 'verifying';
    const status = isDownloading
      ? progress.status === 'verifying'
        ? 'VERIFYING'
        : 'DOWNLOADING'
      : isActive && isInstalled
        ? 'ACTIVE'
        : isInstalled
          ? 'INSTALLED'
          : 'NOT INSTALLED';

    return (
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: isActive ? theme.accentPrimary : theme.cardBorder }]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.modelName, { color: theme.textPrimary }]}>{item.name}</Text>
          <Text style={[styles.badge, { backgroundColor: isActive ? theme.activeTabBg : theme.surfaceElevated, color: isActive ? theme.accentPrimary : theme.textMuted }]}>
            {status}
          </Text>
        </View>
        <Text style={[styles.description, { color: theme.textSecondary }]}>{item.description}</Text>

        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: theme.textMuted }]}>Params: {item.parameterCount}</Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>Size: {item.formattedSize}</Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>RAM: {item.minRamRequirementMb} MB</Text>
        </View>

        {isDownloading && (
          <View style={styles.progressContainer}>
            <View style={styles.progressHeader}>
              <Text style={[styles.progressLabel, { color: theme.accentPrimary }]}>
                {progress.status === 'verifying' ? 'Verifying model checksum…' : `Downloading (${progress.percentage}%)`}
              </Text>
              <ActivityIndicator size="small" color={theme.accentPrimary} />
            </View>
            <View style={[styles.progressBar, { backgroundColor: theme.surfaceElevated }]}>
              <View style={[styles.progressFill, { width: `${progress.percentage}%`, backgroundColor: theme.accentPrimary }]} />
            </View>
          </View>
        )}

        {!isActive && isInstalled && !isDownloading && (
          <View style={styles.btnRow}>
            <TouchableOpacity style={[styles.switchBtn, { backgroundColor: theme.accentPrimary }]} onPress={() => setActiveModel(item.id)}>
              <Text style={[styles.switchBtnText, { color: theme.primaryActionText }]}>Set as Active</Text>
            </TouchableOpacity>
          </View>
        )}
        {!isInstalled && !isDownloading && (
          <TouchableOpacity
            style={[styles.downloadBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder }]}
            onPress={() => handleDownload(item.id)}
          >
            <Text style={[styles.downloadBtnText, { color: theme.textSecondary }]}>Download model</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="AI models" subtitle="Choose a model running on this device" showPrivacyBadge />

      <FlatList
        data={models}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  title: {
    ...Typography.screenTitle,
  },
  subtitle: {
    ...Typography.secondary,
  },
  list: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: 110,
  },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 17,
    marginBottom: 12,
  },
  cardActive: {
    borderColor: DesignTokens.colors.accentPrimary,
    borderWidth: 1.5,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modelName: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  badgeActive: {
    color: '#FFF',
  },
  badgeInactive: {
    color: DesignTokens.colors.textMuted,
  },
  description: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopColor: DesignTokens.colors.borderDark,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  meta: {
    color: DesignTokens.colors.textMuted,
    fontSize: 11,
  },
  progressContainer: {
    marginTop: 10,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  progressBar: {
    height: 6,
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: DesignTokens.colors.accentPrimary,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  switchBtn: {
    flex: 1,
    backgroundColor: DesignTokens.colors.accentPrimary,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  switchBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  downloadBtn: {
    flex: 1,
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  downloadBtnText: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
});
