import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useModelStore } from '../../state/useModelStore';
import { ModelDownloader, type DownloadProgress } from '../../engine/ai/ModelDownloader';
import { DesignTokens } from '../../constants/DesignTokens';
import type { ModelInfo } from '../../constants/ModelCatalog';

const downloader = new ModelDownloader();

export const ModelManagerScreen: React.FC = () => {
  const { models, activeModelId, setActiveModel } = useModelStore();
  const [downloadStates, setDownloadStates] = useState<Record<string, DownloadProgress>>({});

  const handleDownload = async (modelId: string) => {
    downloader.setProgressCallback((prog) => {
      setDownloadStates((prev) => ({ ...prev, [modelId]: prog }));
    });

    try {
      await downloader.downloadModel(modelId);
      setActiveModel(modelId);
    } catch (e: any) {
      console.error(e);
    }
  };

  const renderItem = ({ item }: { item: ModelInfo }) => {
    const isActive = item.id === activeModelId;
    const progress = downloadStates[item.id];
    const isDownloading = progress?.status === 'downloading' || progress?.status === 'verifying';

    return (
      <View style={[styles.card, isActive && styles.cardActive]}>
        <View style={styles.cardHeader}>
          <Text style={styles.modelName}>{item.name}</Text>
          <Text style={[styles.badge, isActive ? styles.badgeActive : styles.badgeInactive]}>
            {isActive ? 'ACTIVE' : 'READY'}
          </Text>
        </View>
        <Text style={styles.description}>{item.description}</Text>

        <View style={styles.metaRow}>
          <Text style={styles.meta}>Params: {item.parameterCount}</Text>
          <Text style={styles.meta}>Size: {item.formattedSize}</Text>
          <Text style={styles.meta}>RAM: {item.minRamRequirementMb} MB</Text>
        </View>

        {isDownloading && (
          <View style={styles.progressContainer}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressLabel}>
                {progress.status === 'verifying' ? 'Verifying SHA-256 Checksum...' : `Downloading (${progress.percentage}%)`}
              </Text>
              <ActivityIndicator size="small" color={DesignTokens.colors.accentPrimary} />
            </View>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${progress.percentage}%` }]} />
            </View>
          </View>
        )}

        {!isActive && !isDownloading && (
          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.switchBtn} onPress={() => setActiveModel(item.id)}>
              <Text style={styles.switchBtnText}>Set as Active</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.downloadBtn} onPress={() => handleDownload(item.id)}>
              <Text style={styles.downloadBtnText}>Verify / Re-download</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Model Manager</Text>
      <Text style={styles.subtitle}>On-device quantized GGUF weights. Run with C++ llama.cpp.</Text>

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
    backgroundColor: DesignTokens.colors.backgroundDark,
    padding: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textSecondary,
    marginBottom: 16,
  },
  list: {
    paddingBottom: 24,
  },
  card: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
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
    borderRadius: 4,
  },
  badgeActive: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    color: '#FFF',
  },
  badgeInactive: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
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
    borderRadius: 6,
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
    borderRadius: 6,
    alignItems: 'center',
  },
  downloadBtnText: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
});
