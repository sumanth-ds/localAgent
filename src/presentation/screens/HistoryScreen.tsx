import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
} from 'react-native';
import { useConversationStore, type Conversation } from '../../state/useConversationStore';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';

interface HistoryScreenProps {
  onSelectConversation: () => void;
}

interface ConversationGroup {
  title: string;
  data: Conversation[];
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({ onSelectConversation }) => {
  const theme = useTheme();
  const {
    conversations,
    activeConversationId,
    setActiveConversation,
    renameConversation,
    deleteConversation,
    clearAllConversations,
  } = useConversationStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const grouped = useMemo<ConversationGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = conversations.filter((c) => {
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.lastMessageSnippet.toLowerCase().includes(q)
      );
    });

    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const yesterdayMidnight = todayMidnight - 24 * 60 * 60 * 1000;
    const sevenDaysAgoMidnight = todayMidnight - 7 * 24 * 60 * 60 * 1000;

    const today: Conversation[] = [];
    const yesterday: Conversation[] = [];
    const previous7Days: Conversation[] = [];
    const older: Conversation[] = [];

    const sorted = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);

    for (const conv of sorted) {
      const ts = conv.updatedAt;
      if (ts >= todayMidnight) {
        today.push(conv);
      } else if (ts >= yesterdayMidnight) {
        yesterday.push(conv);
      } else if (ts >= sevenDaysAgoMidnight) {
        previous7Days.push(conv);
      } else {
        older.push(conv);
      }
    }

    const groups: ConversationGroup[] = [];
    if (today.length > 0) groups.push({ title: 'Today', data: today });
    if (yesterday.length > 0) groups.push({ title: 'Yesterday', data: yesterday });
    if (previous7Days.length > 0) groups.push({ title: 'Previous 7 Days', data: previous7Days });
    if (older.length > 0) groups.push({ title: 'Older', data: older });

    return groups;
  }, [conversations, searchQuery]);

  const handleSelect = (id: string) => {
    setActiveConversation(id);
    onSelectConversation();
  };

  const handleConfirmDelete = (id: string, title: string) => {
    Alert.alert(
      'Delete Conversation',
      `Are you sure you want to delete "${title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteConversation(id) },
      ]
    );
  };

  const handleStartRename = (conv: Conversation) => {
    setEditingConvId(conv.id);
    setEditTitle(conv.title);
  };

  const handleSaveRename = (id: string) => {
    if (editTitle.trim()) {
      renameConversation(id, editTitle.trim());
    }
    setEditingConvId(null);
  };

  const handleConfirmClearAll = () => {
    Alert.alert(
      'Clear All History',
      'This will remove all saved conversations from this device permanently.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => {
            void clearAllConversations().catch((error: unknown) => {
              console.warn('[HistoryScreen] Could not securely clear conversations:', error);
            });
          },
        },
      ]
    );
  };

  const formatTimestamp = (timestamp: number) => {
    const d = new Date(timestamp);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const daysDiff = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff === 1) return 'Yesterday';
    if (daysDiff < 7) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Chat History"
        rightAction={
          conversations.length > 0
            ? {
                icon: <AppIcon name="trash" size={18} color={theme.accentDanger} />,
                onPress: handleConfirmClearAll,
                label: 'Clear all',
              }
            : undefined
        }
      />

      {conversations.length > 0 && (
        <View style={styles.searchWrapper}>
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
              },
            ]}
          >
            <AppIcon name="search" size={16} color={theme.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: theme.textPrimary }]}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search conversations..."
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <AppIcon name="close" size={14} color={theme.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      <SectionList
        sections={grouped}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          grouped.length === 0 && { flex: 1 },
        ]}
        showsVerticalScrollIndicator={false}
        renderSectionHeader={({ section: { title } }) => (
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionHeaderText, { color: theme.textMuted }]}>
              {title}
            </Text>
          </View>
        )}
        renderItem={({ item }) => {
          const isActive = item.id === activeConversationId;
          const isEditing = editingConvId === item.id;
          const timeDisplay = formatTimestamp(item.updatedAt);

          return (
            <TouchableOpacity
              style={[
                styles.itemCard,
                {
                  backgroundColor: isActive ? theme.activeTabBg : theme.card,
                  borderColor: isActive ? theme.accentPrimary : theme.cardBorder,
                },
              ]}
              onPress={() => handleSelect(item.id)}
              activeOpacity={0.7}
            >
              <View style={styles.cardInner}>
                <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
                  <AppIcon name="chat" size={20} color={theme.accentPrimary} />
                </View>

                <View style={styles.cardDetails}>
                  <View style={styles.cardHeader}>
                    {isEditing ? (
                      <View style={styles.renameRow}>
                        <TextInput
                          style={[styles.renameInput, { color: theme.textPrimary, borderColor: theme.border }]}
                          value={editTitle}
                          onChangeText={setEditTitle}
                          autoFocus
                          onSubmitEditing={() => handleSaveRename(item.id)}
                        />
                        <TouchableOpacity
                          onPress={() => handleSaveRename(item.id)}
                          style={[styles.saveBtn, { backgroundColor: theme.accentPrimary }]}
                        >
                          <AppIcon name="check" size={14} color="#FFF" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <Text
                          style={[
                            styles.itemTitle,
                            { color: isActive ? theme.accentPrimary : theme.textPrimary },
                          ]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Text style={[styles.dateText, { color: theme.textMuted }]}>{timeDisplay}</Text>
                      </>
                    )}
                  </View>

                  <Text
                    style={[styles.snippetText, { color: theme.textSecondary }]}
                    numberOfLines={2}
                  >
                    {item.lastMessageSnippet}
                  </Text>

                  <View style={styles.cardFooter}>
                    <Text style={[styles.metaCount, { color: theme.textMuted }]}>
                      {item.messages.length} messages
                    </Text>
                    <View style={styles.actionsRow}>
                      {!isEditing && (
                        <TouchableOpacity
                          style={styles.actionBtn}
                          onPress={() => handleStartRename(item)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <AppIcon name="edit-3" size={14} color={theme.textMuted} />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => handleConfirmDelete(item.id, item.title)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <AppIcon name="trash" size={14} color={theme.accentDanger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            icon={<AppIcon name="chat" size={32} color={theme.accentPrimary} />}
            title="No Chat History"
            description="Your conversations will be stored on-device here."
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  searchWrapper: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.sm,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    marginLeft: DesignTokens.spacing.sm,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: DesignTokens.spacing.xl,
  },
  sectionHeader: {
    paddingVertical: 6,
    paddingTop: 14,
  },
  sectionHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  itemCard: {
    borderRadius: 22,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  cardInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  cardDetails: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemTitle: {
    ...Typography.bodyMedium,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
    marginRight: DesignTokens.spacing.sm,
  },
  dateText: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  snippetText: {
    ...Typography.secondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 8,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  metaCount: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionBtn: {
    padding: 4,
  },
  renameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  renameInput: {
    flex: 1,
    height: 36,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  saveBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
