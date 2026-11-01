import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConversationStore, type Conversation } from '../../state/useConversationStore';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { AppIcon } from './AppIcon';
import { EmptyState } from './EmptyState';

interface ChatHistoryDrawerProps {
  visible: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onBrowseSkills: () => void;
}

export const ChatHistoryDrawer: React.FC<ChatHistoryDrawerProps> = ({
  visible,
  onClose,
  onNewChat,
  onBrowseSkills,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {
    conversations,
    activeConversationId,
    setActiveConversation,
    deleteConversation,
    clearAllConversations,
  } = useConversationStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState<
    { type: 'delete'; id: string; title: string } | { type: 'clear' } | null
  >(null);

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
    onClose();
  };

  const handleNewChatPress = () => {
    onNewChat();
    onClose();
  };

  const handleConfirmDelete = (id: string, title: string) => {
    setPendingConfirmation({ type: 'delete', id, title });
  };

  const handleConfirmClearAll = () => {
    setPendingConfirmation({ type: 'clear' });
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
            accessibilityLabel="Delete conversation"
          >
            <AppIcon name="trash" size={15} color={theme.textMuted} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={() => {
        if (pendingConfirmation) setPendingConfirmation(null);
        else onClose();
      }}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        <View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: theme.background,
              borderColor: theme.cardBorder,
              paddingTop: insets.top,
              paddingBottom: insets.bottom,
            },
          ]}
        >
          {/* Header Row */}
          <View style={[styles.headerRow, { borderBottomColor: theme.border }]}>
            <View style={styles.headerLeft}>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                Chat History
              </Text>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                style={[styles.closeBtn, styles.newChatIconBtn, { backgroundColor: theme.accentPrimary }]}
                onPress={handleNewChatPress}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="New chat"
              >
                <AppIcon name="plus" size={20} color={theme.primaryActionText} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
                onPress={onClose}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon name="close" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.skillsDiscoveryCard,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() => {
              onBrowseSkills();
              onClose();
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Explore AI skills"
            accessibilityHint="See what your assistant can do"
          >
            <AppIcon name="sparkles" size={20} color={theme.accentPrimary} />
            <View style={styles.skillsDiscoveryText}>
              <Text style={[styles.skillsDiscoveryTitle, { color: theme.textPrimary }]}>
                Explore AI skills
              </Text>
              <Text style={[styles.skillsDiscoveryDescription, { color: theme.textSecondary }]}>
                See what your assistant can do
              </Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={theme.textMuted} />
          </TouchableOpacity>

          {/* Search bar */}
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
                  placeholder="Search previous chats..."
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

          {/* List of Conversations */}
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
                icon={<AppIcon name="chat" size={28} color={theme.accentPrimary} />}
                title="No chat history"
                description="Your conversations are saved locally on this device."
                actionLabel="Start New Chat"
                onAction={handleNewChatPress}
              />
            }
            showsVerticalScrollIndicator={false}
          />

          {/* Bottom Footer Actions */}
          {conversations.length > 0 && (
            <View style={[styles.footer, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={styles.clearAllBtn}
                onPress={handleConfirmClearAll}
                activeOpacity={0.7}
              >
                <AppIcon name="trash" size={15} color={theme.accentDanger} />
                <Text style={[styles.clearAllText, { color: theme.accentDanger }]}>
                  Clear all chat history
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
      {pendingConfirmation && (
        <View style={styles.confirmationOverlay}>
          <TouchableOpacity
            style={styles.confirmationBackdrop}
            activeOpacity={1}
            onPress={() => setPendingConfirmation(null)}
            accessibilityLabel="Cancel confirmation"
          />
          <View
            style={[
              styles.confirmationDialog,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
            accessibilityRole="alert"
          >
            <View style={[styles.confirmationIcon, { backgroundColor: theme.accentDanger + '20' }]}>
              <AppIcon name="trash" size={20} color={theme.accentDanger} />
            </View>
            <Text style={[styles.confirmationTitle, { color: theme.textPrimary }]}>
              {pendingConfirmation.type === 'delete' ? 'Delete this conversation?' : 'Clear all conversations?'}
            </Text>
            <Text style={[styles.confirmationDescription, { color: theme.textSecondary }]}>
              {pendingConfirmation.type === 'delete'
                ? `“${pendingConfirmation.title}” and its messages will be permanently removed from this device.`
                : 'All saved conversations and their messages will be permanently removed from this device.'}
            </Text>
            <View style={styles.confirmationActions}>
              <TouchableOpacity
                style={[styles.confirmationButton, styles.cancelConfirmationButton, { borderColor: theme.border }]}
                onPress={() => setPendingConfirmation(null)}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <Text style={[styles.cancelConfirmationText, { color: theme.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmationButton, { backgroundColor: theme.accentDanger }]}
                onPress={() => {
                  if (pendingConfirmation.type === 'delete') {
                    deleteConversation(pendingConfirmation.id);
                  } else {
                    void clearAllConversations().catch((error: unknown) => {
                      console.warn('[ChatHistoryDrawer] Could not securely clear conversations:', error);
                    });
                  }
                  setPendingConfirmation(null);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Text style={styles.deleteConfirmationText}>
                  {pendingConfirmation.type === 'delete' ? 'Delete chat' : 'Clear all'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheetContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '88%',
    borderTopRightRadius: DesignTokens.borderRadius.xl,
    borderBottomRightRadius: DesignTokens.borderRadius.xl,
    borderRightWidth: 1,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: DesignTokens.spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sheetTitle: {
    ...Typography.sectionTitle,
    fontSize: 17,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  newChatIconBtn: {
    width: 40,
    height: 40,
  },
  skillsDiscoveryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.md,
    marginHorizontal: DesignTokens.spacing.lg,
    marginTop: DesignTokens.spacing.md,
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  skillsDiscoveryText: {
    flex: 1,
  },
  skillsDiscoveryTitle: {
    ...Typography.bodyMedium,
    fontSize: 14,
    fontWeight: '600',
  },
  skillsDiscoveryDescription: {
    ...Typography.smallMeta,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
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
    height: 38,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    marginLeft: DesignTokens.spacing.sm,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: DesignTokens.spacing.xl,
  },
  itemCard: {
    borderRadius: DesignTokens.borderRadius.md,
    padding: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.sm,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  itemTitle: {
    ...Typography.bodyMedium,
    fontSize: 14,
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
    lineHeight: 17,
    marginBottom: 6,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 4,
  },
  metaCount: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  deleteBtn: {
    padding: 4,
  },
  footer: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  clearAllText: {
    ...Typography.smallMeta,
    fontWeight: '600',
  },
  confirmationOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: DesignTokens.spacing.xl,
    zIndex: 2,
  },
  confirmationBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
  },
  confirmationDialog: {
    width: '100%',
    maxWidth: 380,
    padding: DesignTokens.spacing.xl,
    borderRadius: DesignTokens.borderRadius.xl,
    borderWidth: 1,
    elevation: 12,
  },
  confirmationIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: DesignTokens.spacing.md,
  },
  confirmationTitle: {
    ...Typography.sectionTitle,
    fontSize: 18,
    marginBottom: DesignTokens.spacing.xs,
  },
  confirmationDescription: {
    ...Typography.secondary,
    lineHeight: 21,
    marginBottom: DesignTokens.spacing.xl,
  },
  confirmationActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: DesignTokens.spacing.sm,
  },
  confirmationButton: {
    minWidth: 104,
    minHeight: 44,
    paddingHorizontal: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelConfirmationButton: {
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  cancelConfirmationText: {
    ...Typography.bodyMedium,
    fontSize: 14,
  },
  deleteConfirmationText: {
    ...Typography.bodyMedium,
    color: '#FFFFFF',
    fontSize: 14,
  },
});
