import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { useMemoryStore } from '../../../../state/useMemoryStore';
import type { MemoryCategory } from '../../../../types/memory';

interface MemorySkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const CATEGORIES: { label: string; value: MemoryCategory }[] = [
  { label: 'Fact', value: 'IMPORTANT_FACT' },
  { label: 'Preference', value: 'PREFERENCE' },
  { label: 'Contact', value: 'CONTACT' },
  { label: 'Project', value: 'PROJECT' },
];

export const MemorySkillView: React.FC<MemorySkillViewProps> = ({ onBack, onOpenDetails }) => {
  const theme = useTheme();
  const memories = useMemoryStore((s) => s.memories);
  const [factText, setFactText] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('IMPORTANT_FACT');
  const [search, setSearch] = useState('');

  const filteredMemories = memories.filter((m) => {
    if (!search.trim()) return true;
    return m.factText.toLowerCase().includes(search.toLowerCase());
  });

  const handleSaveMemory = () => {
    if (factText.trim()) {
      useMemoryStore.getState().addMemory(factText.trim(), category);
      setFactText('');
    }
  };

  const handleDelete = async (id: string) => {
    await useMemoryStore.getState().deleteMemory(id);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            onBack();
          }}
          style={styles.headerBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Back to skills"
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
            Personal Memory Vault
          </Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {memories.length} persistent fact{memories.length === 1 ? '' : 's'} stored on device
          </Text>
        </View>
        {onOpenDetails && (
          <TouchableOpacity
            onPress={() => {
              triggerHaptic('selection');
              onOpenDetails();
            }}
            style={styles.headerBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Skill information"
          >
            <AppIcon name="info" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={filteredMemories}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            {/* Create Memory Card */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>
                Teach Assistant a New Fact
              </Text>
              <TextInput
                style={[
                  styles.inputArea,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="e.g. My favorite coffee is flat white with oat milk, or Alice is my project manager..."
                placeholderTextColor={theme.textMuted}
                value={factText}
                onChangeText={setFactText}
                multiline
              />

              <View style={styles.catRow}>
                {CATEGORIES.map((c) => {
                  const isSel = category === c.value;
                  return (
                    <TouchableOpacity
                      key={c.value}
                      onPress={() => setCategory(c.value)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: isSel ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSel ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Category ${c.label}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={[
                          styles.catText,
                          {
                            color: isSel ? theme.accentPrimary : theme.textSecondary,
                            fontWeight: isSel ? '700' : '500',
                          },
                        ]}
                      >
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: factText.trim() ? theme.accentPrimary : theme.chipBg,
                  },
                ]}
                onPress={handleSaveMemory}
                disabled={!factText.trim()}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Save memory record"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="sparkles"
                  size={16}
                  color={factText.trim() ? theme.primaryActionText : theme.textMuted}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: factText.trim() ? theme.primaryActionText : theme.textMuted },
                  ]}
                >
                  Save Fact
                </Text>
              </TouchableOpacity>
            </View>

            {/* Search Input when memories exist */}
            {memories.length > 2 && (
              <View
                style={[
                  styles.searchContainer,
                  { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                ]}
              >
                <AppIcon name="search" size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                  placeholder="Search stored facts..."
                  placeholderTextColor={theme.textMuted}
                  value={search}
                  onChangeText={setSearch}
                />
                {search.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearch('')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search text"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="close" size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
              Stored Memory Records
            </Text>
          </>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.card,
              styles.itemCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.cardInner}>
              <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="sparkles" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.cardDetails}>
                <View style={styles.itemHeader}>
                  <View
                    style={[
                      styles.categoryBadge,
                      { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                    ]}
                  >
                    <Text style={[styles.categoryBadgeText, { color: theme.textSecondary }]}>
                      {item.category}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleDelete(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Delete fact"
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.itemBody, { color: theme.textPrimary }]}>{item.factText}</Text>
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="sparkles" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {search ? 'No facts found matching query.' : 'No personal memories recorded yet.'}
            </Text>
          </View>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 12,
  },
  headerBtn: { padding: 4 },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  listContent: { padding: 16 },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
    ...Platform.select({
      ios: { shadowColor: DesignTokens.colors.backgroundDark, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8 },
      android: { elevation: 1 },
    }),
  },
  cardHeading: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  inputArea: {
    fontSize: 13,
    minHeight: 70,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  catChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1 },
  catText: { fontSize: 11 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 14,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  sectionHeading: { fontSize: 13, fontWeight: '600', marginBottom: 10, paddingHorizontal: 4 },
  itemCard: { marginBottom: 10, padding: 14 },
  cardInner: { flexDirection: 'row', alignItems: 'flex-start' },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardDetails: { flex: 1 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  categoryBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  categoryBadgeText: { fontSize: 10, fontWeight: '700' },
  itemBody: { fontSize: 13, lineHeight: 18 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 10 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
