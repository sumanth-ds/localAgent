import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface FileResult {
  name: string;
  uri?: string;
  size?: number;
  mimeType?: string;
}

interface FileSearchToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const FILE_TYPES = [
  { key: '', label: 'All' },
  { key: 'pdf', label: 'PDF' },
  { key: 'doc', label: 'Docs' },
  { key: 'image', label: 'Images' },
  { key: 'audio', label: 'Audio' },
] as const;

export const FileSearchToolView: React.FC<FileSearchToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [fileType, setFileType] = useState<string>('');
  const [results, setResults] = useState<FileResult[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const runSearch = async (selectedType = fileType) => {
    triggerHaptic('light');
    setLoading(true);
    setMessage(null);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'file_search',
        'search',
        { query: query.trim() || '*', fileType: selectedType },
        { sessionId: `files-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      const data = res.data as { files?: FileResult[] } | undefined;
      if (Array.isArray(data?.files)) {
        setResults(data.files);
      } else {
        setResults([]);
        setMessage(res.message);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'File search failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolWorkspaceLayout
      title="File Explorer"
      subtitle="Search local documents & media"
      icon="folder"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong }]}>
          <AppIcon name="search" size={16} color={theme.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: theme.textPrimary }]}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void runSearch()}
            placeholder="Search filename or keyword..."
            placeholderTextColor={theme.textMuted}
            returnKeyType="search"
          />
        </View>
        <TouchableOpacity
          style={[styles.goBtn, { backgroundColor: theme.accentPrimary }]}
          onPress={() => void runSearch()}
          accessibilityRole="button"
          accessibilityLabel="Search files"
        >
          <Text style={[styles.goBtnText, { color: theme.primaryActionText }]}>Find</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipContent}>
        {FILE_TYPES.map((ft) => {
          const active = fileType === ft.key;
          return (
            <TouchableOpacity
              key={ft.label}
              onPress={() => {
                triggerHaptic('selection');
                setFileType(ft.key);
                void runSearch(ft.key);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.activeTabBg : theme.chipBg,
                  borderColor: active ? theme.accentPrimary : theme.chipBorder,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Filter ${ft.label} files`}
            >
              <Text style={[styles.chipText, { color: active ? theme.accentPrimary : theme.textSecondary }]}>
                {ft.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accentPrimary} />
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item, idx) => `${item.name}-${idx}`}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <AppIcon name="folder" size={34} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {message || 'Enter a filename or choose a filter to browse local files.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.fileCard, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}>
              <View style={[styles.fileIcon, { backgroundColor: theme.accentSoft }]}>
                <AppIcon name="file-text" size={18} color={theme.accentPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fileName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.fileMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                  {item.mimeType || 'Local file'}
                </Text>
              </View>
            </View>
          )}
        />
      )}
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.md,
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  goBtn: {
    height: 46,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtnText: { fontSize: 14, fontWeight: '700' },
  chipScroll: { maxHeight: 46, marginTop: 10 },
  chipContent: { paddingHorizontal: DesignTokens.spacing.md, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  listContent: { padding: DesignTokens.spacing.md, gap: 10 },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  fileIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: { fontSize: 14, fontWeight: '700' },
  fileMeta: { fontSize: 12, marginTop: 2 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
