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
import { useNotesStore } from '../../../../state/useNotesStore';

interface NotesSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

export const NotesSkillView: React.FC<NotesSkillViewProps> = ({ onBack, onOpenDetails }) => {
  const theme = useTheme();
  const notes = useNotesStore((s) => s.notes);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredNotes = notes.filter((note) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return note.title.toLowerCase().includes(q) || note.content.toLowerCase().includes(q);
  });

  const handleSaveNote = () => {
    if (newTitle.trim() || newContent.trim()) {
      useNotesStore.getState().addNote(newTitle.trim() || 'Untitled Note', newContent.trim());
      setNewTitle('');
      setNewContent('');
    }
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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Local Notes</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {notes.length} {notes.length === 1 ? 'note' : 'notes'} saved on device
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
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>Create New Note</Text>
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
                  {
                    backgroundColor:
                      newTitle.trim() || newContent.trim() ? theme.accentPrimary : theme.chipBg,
                  },
                ]}
                onPress={handleSaveNote}
                disabled={!newTitle.trim() && !newContent.trim()}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Save note"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="plus"
                  size={16}
                  color={
                    newTitle.trim() || newContent.trim()
                      ? theme.primaryActionText
                      : theme.textMuted
                  }
                  strokeWidth={2.5}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    {
                      color:
                        newTitle.trim() || newContent.trim()
                          ? theme.primaryActionText
                          : theme.textMuted,
                    },
                  ]}
                >
                  Save Note
                </Text>
              </TouchableOpacity>
            </View>

            {/* Search Input when notes exist */}
            {notes.length > 2 && (
              <View
                style={[
                  styles.searchContainer,
                  { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                ]}
              >
                <AppIcon name="search" size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                  placeholder="Search saved notes..."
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

            <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>Saved Notes</Text>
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
                <AppIcon name="file-text" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.cardDetails}>
                <View style={styles.itemHeader}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <TouchableOpacity
                    onPress={() => useNotesStore.getState().deleteNote(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Delete note"
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.itemBody, { color: theme.textSecondary }]}>{item.content}</Text>
              </View>
            </View>
          </View>
        )}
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
  cardHeading: { fontSize: 15, fontWeight: '700', marginBottom: 12 },
  input: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textArea: {
    fontSize: 13,
    minHeight: 70,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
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
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  itemTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8 },
  itemBody: { fontSize: 13, lineHeight: 18 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 10 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
