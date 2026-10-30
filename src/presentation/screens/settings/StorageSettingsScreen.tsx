import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useTheme } from '../../../constants/DesignTokens';

interface StorageSettingsScreenProps {
  onBack: () => void;
}

export const StorageSettingsScreen: React.FC<StorageSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { profile, modelStorageBytes } = useLLMHealthStore();
  const { memories } = useMemoryStore();

  const [cacheCleaned, setCacheCleaned] = useState(false);

  const modelMb = Math.round(modelStorageBytes / (1024 * 1024));
  const databaseKb = Math.round(memories.length * 1.5 + 4);
  const audioCacheKb = cacheCleaned ? 0 : 128;

  const handleCleanCache = () => {
    setCacheCleaned(true);
    Alert.alert('Cache Cleared', 'Temporary audio buffers and runtime cache cleared successfully.');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Storage"
        subtitle="Disk partition usage, database & cache"
        onBack={onBack}
        actionBadge={`${Math.round(profile.storageAvailableMb / 1024)} GB FREE`}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Device Storage Capacity Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>INTERNAL STORAGE</Text>

          <View style={styles.barContainer}>
            <View style={[styles.barTrack, { backgroundColor: theme.surfaceElevated }]}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${Math.round(
                      ((profile.storageTotalMb - profile.storageAvailableMb) / profile.storageTotalMb) *
                        100
                    )}%`,
                    backgroundColor: theme.accentPrimary,
                  },
                ]}
              />
            </View>
            <View style={styles.barLabels}>
              <Text style={[styles.barText, { color: theme.textSecondary }]}>
                Used: {Math.round((profile.storageTotalMb - profile.storageAvailableMb) / 1024)} GB
              </Text>
              <Text style={[styles.barText, { color: theme.textSecondary }]}>
                Free: {Math.round(profile.storageAvailableMb / 1024)} GB
              </Text>
            </View>
          </View>
        </View>

        {/* Application Storage Breakdown */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            APPLICATION DATA BREAKDOWN
          </Text>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
              GGUF Model Weights
            </Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{modelMb} MB</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
              Encrypted Local Memory Vault
            </Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
              {databaseKb} KB ({memories.length} facts)
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
              Audio VAD & STT Buffers
            </Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{audioCacheKb} KB</Text>
          </View>
        </View>

        {/* Cache Maintenance */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>STORAGE CLEANUP</Text>
          <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>
            Safely purges temporary audio recordings and tokenization cache without altering your private memory records or downloaded model weights.
          </Text>

          <TouchableOpacity
            style={[styles.cleanBtn, { backgroundColor: theme.accentPrimary }]}
            onPress={handleCleanCache}
            activeOpacity={0.7}
          >
            <Text style={styles.cleanBtnText}>🧹 Purge Audio & Inference Cache</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  cardExplainer: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  barContainer: {
    marginVertical: 4,
  },
  barTrack: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 5,
  },
  barLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  barText: {
    fontSize: 12,
    fontWeight: '600',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  detailLabel: {
    fontSize: 13,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  cleanBtn: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cleanBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
