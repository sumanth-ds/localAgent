import React, { useMemo, useState } from 'react';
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
import { useNotesStore } from '../../../../state/useNotesStore';
import type { NoteItem } from '../../../../types/entities';

export interface NotesSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

export const NotesSkillView: React.FC<NotesSkillViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const notes = useNotesStore((s) => s.notes);

  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredNotes = useMemo(() => {
    return useNotesStore.getState().searchNotes(searchQuery);
  }, [notes, searchQuery]);

  const canSave = Boolean(newTitle.trim() || newContent.trim());

  const handleSaveItem = () => {
    if (!canSave) return;
    triggerHaptic('medium');
    useNotesStore.getState().addNote(newTitle.trim() || 'Untitled Note', newContent.trim());
    setNewTitle('');
    setNewContent('');
  };

  const renderItem = ({ item }: { item: NoteItem }) => {
    return (
      <View
        style={[
          styles.card,
          styles.itemCard,
          { backgroundColor: theme.card, borderColor: theme.cardBorder },
        ]}
      >
        <View style={styles.cardInner}>
          <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
            <AppIcon name="file-text" size={20} color={theme.accentPrimary} />
          </View>

          <View style={styles.cardDetails}>
            <View style={styles.itemHeader}>
              <Text
                style={[styles.itemTitle, { color: theme.textPrimary }]}
                numberOfLines={2}
              >
                {item.title}
              </Text>
              <View style={styles.itemActions}>
                <TouchableOpacity
                  onPress={() => {
                    triggerHaptic('selection');
                    useNotesStore.getState().togglePin(item.id);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={item.isPinned ? 'Unpin note' : 'Pin note'}
                >
                  <AppIcon
                    name="map-pin"
                    size={16}
                    color={item.isPinned ? theme.accentPrimary : theme.textMuted}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    triggerHaptic('medium');
                    useNotesStore.getState().deleteNote(item.id);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Delete note"
                >
                  <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                </TouchableOpacity>
              </View>
            </View>

            {Boolean(item.content) && (
              <Text style={[styles.itemBody, { color: theme.textSecondary }]} numberOfLines={4}>
                {item.content}
              </Text>
            )}
          </View>
        </View>
      </View>
    );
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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Notes</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {notes.length} {notes.length === 1 ? 'note' : 'notes'} saved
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
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            {/* Create Note Card */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.cardBorder },
              ]}
            >
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>New Note</Text>

              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="Title (optional)..."
                placeholderTextColor={theme.textMuted}
                value={newTitle}
                onChangeText={setNewTitle}
              />

              <TextInput
                style={[
                  styles.textArea,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="Type your note content..."
                placeholderTextColor={theme.textMuted}
                value={newContent}
                onChangeText={setNewContent}
                multiline
              />

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: canSave ? theme.accentPrimary : theme.chipBg },
                ]}
                onPress={handleSaveItem}
                disabled={!canSave}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Save note"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="plus"
                  size={16}
                  color={canSave ? theme.primaryActionText : theme.textMuted}
                  strokeWidth={2.5}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: canSave ? theme.primaryActionText : theme.textMuted },
                  ]}
                >
                  Save Note
                </Text>
              </TouchableOpacity>
            </View>

            {/* Search Input */}
            {notes.length > 0 && (
              <View
                style={[
                  styles.searchContainer,
                  { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                ]}
              >
                <AppIcon name="search" size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                  placeholder="Search notes..."
                  placeholderTextColor={theme.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search text"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="close" size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>Notes</Text>
          </>
        }
        renderItem={renderItem}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="file-text" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {searchQuery ? 'No notes match your search.' : 'No notes saved yet.'}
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
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm + 6,
    paddingBottom: DesignTokens.spacing.sm + 2,
    gap: DesignTokens.spacing.sm + 4,
  },
  headerBtn: { padding: DesignTokens.spacing.xs },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  listContent: { padding: DesignTokens.spacing.md },
  card: {
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.xl,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.sm + 6,
    ...Platform.select({
      ios: {
        shadowColor: DesignTokens.colors.backgroundDark,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: { elevation: 1 },
    }),
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: DesignTokens.spacing.sm + 4,
  },
  input: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: DesignTokens.spacing.sm,
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm + 2,
  },
  textArea: {
    fontSize: 13,
    minHeight: 70,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm + 2,
    marginBottom: DesignTokens.spacing.sm + 2,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.sm + 4,
    borderRadius: DesignTokens.borderRadius.md + 2,
    gap: DesignTokens.spacing.sm,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm,
    marginBottom: DesignTokens.spacing.sm + 6,
    gap: DesignTokens.spacing.sm,
  },
  searchInput: { flex: 1, fontSize: 14 },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: DesignTokens.spacing.sm + 2,
    paddingHorizontal: DesignTokens.spacing.xs,
  },
  itemCard: { marginBottom: DesignTokens.spacing.sm + 2, padding: DesignTokens.spacing.sm + 6 },
  cardInner: { flexDirection: 'row', alignItems: 'flex-start' },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.sm + 4,
  },
  cardDetails: { flex: 1 },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: DesignTokens.spacing.xs,
  },
  itemTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: DesignTokens.spacing.sm },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: DesignTokens.spacing.sm + 2 },
  itemBody: { fontSize: 13, lineHeight: 18 },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.xl + 8,
    gap: DesignTokens.spacing.sm + 2,
  },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
