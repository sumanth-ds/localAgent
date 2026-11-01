import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Alert,
} from 'react-native';
import { useConversationStore, type Conversation } from '../../state/useConversationStore';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';

interface HistoryScreenProps {
  onSelectConversation: () => void;
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({ onSelectConversation }) => {
  const theme = useTheme();
  const { conversations, activeConversationId, setActiveConversation, deleteConversation, clearAllConversations } =
    useConversationStore();

  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return conversations;
    const q = searchQuery.toLowerCase();
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessageSnippet.toLowerCase().includes(q)
    );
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

  const renderItem = ({ item }: { item: Conversation }) => {
    const isActive = item.id === activeConversationId;
    const dateStr = new Date(item.updatedAt).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });

    return (
      <TouchableOpacity
        style={[
          styles.itemCard,
          {
            backgroundColor: isActive ? theme.surfaceElevated : theme.card,
            borderColor: isActive ? theme.accentPrimary : theme.cardBorder,
          },
        ]}
        onPress={() => handleSelect(item.id)}
        activeOpacity={0.7}
      >
        <View style={styles.cardHeader}>
          <Text
            style={[
              styles.itemTitle,
              { color: theme.textPrimary },
            ]}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <Text style={[styles.dateText, { color: theme.textMuted }]}>{dateStr}</Text>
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
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => handleConfirmDelete(item.id, item.title)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <AppIcon name="trash" size={16} color={theme.textMuted} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="History"
        subtitle="Saved locally on this device"
        showPrivacyBadge={true}
        rightAction={
          conversations.length > 0
            ? {
                icon: <AppIcon name="trash" size={18} color={theme.accentDanger} />,
                onPress: handleConfirmClearAll,
                label: 'Clear All',
              }
            : undefined
        }
      />

      {/* Search Input */}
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
            <AppIcon name="search" size={18} color={theme.textMuted} />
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
                <AppIcon name="stop" size={16} color={theme.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Conversation list */}
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.listContent,
          filtered.length === 0 && { flex: 1 },
        ]}
        ListEmptyComponent={
          <EmptyState
            icon={<AppIcon name="chat" size={30} color={theme.accentPrimary} />}
            title="No conversations yet"
            description="Your locally saved AI discussions will appear here."
            actionLabel="Start Conversation"
            onAction={onSelectConversation}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingBottom: 84, // Bottom nav clearance
  },
  searchWrapper: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.sm,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    marginLeft: DesignTokens.spacing.sm,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: DesignTokens.spacing.xl,
  },
  itemCard: {
    borderRadius: DesignTokens.borderRadius.lg,
    padding: DesignTokens.spacing.lg,
    marginBottom: DesignTokens.spacing.md,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemTitle: {
    ...Typography.bodyMedium,
    fontWeight: '600',
    flex: 1,
    marginRight: DesignTokens.spacing.sm,
  },
  dateText: {
    ...Typography.smallMeta,
  },
  snippetText: {
    ...Typography.secondary,
    lineHeight: 18,
    marginBottom: DesignTokens.spacing.sm,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: DesignTokens.spacing.xs + 2,
  },
  metaCount: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  deleteBtn: {
    padding: 4,
  },
});
