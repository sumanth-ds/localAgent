import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  SectionList,
  TextInput,
  Animated,
  Easing,
  PanResponder,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConversationStore, type Conversation } from '../../state/useConversationStore';
import { useTheme, Typography, HistoryTypography, DesignTokens, FontFamily, FontSizes, FontWeights, LineHeights, LetterSpacings } from '../../shared/theme';
import { AppIcon } from './AppIcon';
import { EmptyState } from './EmptyState';

interface ChatHistoryDrawerProps {
  visible: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onBrowseSkills: () => void;
  onOpenVoice?: () => void;
  onOpenSettings?: () => void;
  activeTab?: 'chat' | 'voice' | 'settings';
}

interface ConversationGroup {
  title: string;
  data: Conversation[];
}

export const ChatHistoryDrawer: React.FC<ChatHistoryDrawerProps> = ({
  visible,
  onClose,
  onNewChat,
  onBrowseSkills,
  onOpenVoice,
  onOpenSettings,
  activeTab = 'chat',
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const drawerWidth = Math.min(380, screenWidth * 0.86);

  const {
    conversations,
    activeConversationId,
    setActiveConversation,
    renameConversation,
    deleteConversation,
    clearAllConversations,
  } = useConversationStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [editingConv, setEditingConv] = useState<{ id: string; title: string } | null>(null);
  const [editTitleInput, setEditTitleInput] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState<
    { type: 'delete'; id: string; title: string } | { type: 'clear' } | null
  >(null);

  // ─── Smooth Drawer Slide & Fade Animations ─────────────────────────────────
  const slideAnim = useRef(new Animated.Value(-drawerWidth)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const [isRendered, setIsRendered] = useState(visible);

  const isClosingRef = useRef(false);

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      setIsRendered(true);
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.spring(slideAnim, {
          toValue: 0,
          tension: 65,
          friction: 11,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: -drawerWidth,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        isClosingRef.current = false;
        setIsRendered(false);
      });
    }
  }, [visible, drawerWidth, fadeAnim, slideAnim]);

  const handleClose = (afterClose?: () => void) => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: -drawerWidth,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      isClosingRef.current = false;
      onClose();
      afterClose?.();
    });
  };

  // ─── Swipe-to-close gesture ────────────────────────────────────────────────
  // The PanResponder is created once, so it reads every changing value through
  // a ref. Capturing props/state directly would pin the first render's values.
  const visibleRef = useRef(visible);
  const editingConvRef = useRef(editingConv);
  const drawerWidthRef = useRef(drawerWidth);
  const handleCloseRef = useRef(handleClose);
  const slideOffsetRef = useRef(-drawerWidth);
  const gestureStartOffset = useRef(-drawerWidth);

  useEffect(() => {
    visibleRef.current = visible;
    editingConvRef.current = editingConv;
    drawerWidthRef.current = drawerWidth;
    handleCloseRef.current = handleClose;
  });

  // Mirror the native-driven slide animation so a drag starts from wherever the
  // drawer currently sits, even if the user grabs it mid-animation.
  useEffect(() => {
    const listenerId = slideAnim.addListener(({ value }) => {
      slideOffsetRef.current = value;
    });
    return () => slideAnim.removeListener(listenerId);
  }, [slideAnim]);

  const drawerPanResponderRef = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!drawerPanResponderRef.current) {
    drawerPanResponderRef.current = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => {
        if (!visibleRef.current || editingConvRef.current) return false;
        // Require clear horizontal intent before stealing the gesture
        return Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;
      },
      onPanResponderGrant: () => {
        slideAnim.stopAnimation();
        gestureStartOffset.current = slideOffsetRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        if (editingConvRef.current) return;
        const nextX = Math.min(
          0,
          Math.max(-drawerWidthRef.current, gestureStartOffset.current + gesture.dx)
        );
        slideAnim.setValue(nextX);
      },
      onPanResponderRelease: (_, gesture) => {
        if (editingConvRef.current) {
          setEditingConv(null);
          return;
        }
        // Close once the drawer travels past 30% of its width
        if (gesture.dx < -drawerWidthRef.current * 0.3) {
          handleCloseRef.current();
        } else {
          Animated.spring(slideAnim, {
            toValue: 0,
            tension: 65,
            friction: 11,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(slideAnim, {
          toValue: 0,
          tension: 65,
          friction: 11,
          useNativeDriver: true,
        }).start();
      },
    });
  }
  const drawerPanResponder = drawerPanResponderRef.current;

  // ─── Date Grouping Logic ───────────────────────────────────────────────────
  const groupedConversations = useMemo<ConversationGroup[]>(() => {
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

    // Sort descending by updated timestamp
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
    handleClose();
  };

  const handleNewChatPress = () => {
    onNewChat();
    handleClose();
  };

  const handleOpenRename = (conv: Conversation) => {
    setEditingConv({ id: conv.id, title: conv.title });
    setEditTitleInput(conv.title);
  };

  const handleSaveRename = () => {
    if (editingConv && editTitleInput.trim()) {
      renameConversation(editingConv.id, editTitleInput.trim());
    }
    setEditingConv(null);
    setEditTitleInput('');
  };

  const handleConfirmDelete = (id: string, title: string) => {
    setPendingConfirmation({ type: 'delete', id, title });
  };

  const handleConfirmClearAll = () => {
    setPendingConfirmation({ type: 'clear' });
  };

  const formatTimestamp = (timestamp: number) => {
    const d = new Date(timestamp);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();

    if (isToday) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const daysDiff = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff === 1) {
      return 'Yesterday';
    }
    if (daysDiff < 7) {
      return d.toLocaleDateString([], { weekday: 'short' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  if (!isRendered && !visible) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      animationType="none"
      transparent={true}
      statusBarTranslucent={true}
      navigationBarTranslucent={true}
      onRequestClose={() => {
        if (editingConv) {
          setEditingConv(null);
        } else if (pendingConfirmation) {
          setPendingConfirmation(null);
        } else {
          handleClose();
        }
      }}
    >
      <View style={styles.overlay}>
        {/* Animated backdrop with fade */}
        <Animated.View
          style={[
            styles.backdrop,
            {
              opacity: fadeAnim,
            },
          ]}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => handleClose()}
            accessibilityRole="button"
            accessibilityLabel="Close chat history"
          />
        </Animated.View>

        {/* Animated Slide-in Sidebar */}
        <Animated.View
          {...drawerPanResponder.panHandlers}
          style={[
            styles.sheetContainer,
            {
              width: drawerWidth,
              backgroundColor: theme.background,
              borderColor: theme.glassBorder,
              paddingTop: insets.top + (Platform.OS === 'android' ? 8 : 4),
              paddingBottom: insets.bottom + 12,
              transform: [{ translateX: slideAnim }],
            },
          ]}
        >
          {/* Header Row */}
          <View style={[styles.headerRow, { borderBottomColor: theme.glassBorder }]}>
            <View style={styles.headerLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: theme.accentSoft }]}>
                <AppIcon name="chat" size={18} color={theme.accentPrimary} />
              </View>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                Conversations
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.glassBgSecondary,
                  borderColor: theme.glassBorder,
                  borderWidth: 1,
                },
              ]}
              onPress={() => handleClose()}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close drawer"
            >
              <AppIcon name="close" size={16} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* New Chat Primary Action Button */}
          <View style={styles.newChatWrapper}>
            <TouchableOpacity
              style={[
                styles.newChatButton,
                {
                  backgroundColor: theme.accentPrimary,
                  shadowColor: theme.accentPrimary,
                },
              ]}
              onPress={handleNewChatPress}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Start new conversation"
            >
              <AppIcon name="plus" size={18} color={theme.primaryActionText} />
              <Text style={[styles.newChatButtonText, { color: theme.primaryActionText }]}>
                New Conversation
              </Text>
            </TouchableOpacity>
          </View>

          {/* Search Bar */}
          {conversations.length > 0 && (
            <View style={styles.searchWrapper}>
              <View
                style={[
                  styles.searchBar,
                  {
                    backgroundColor: theme.glassBg,
                    borderColor: theme.glassBorder,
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
                  autoCorrect={false}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search input"
                  >
                    <AppIcon name="close" size={14} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {/* Explore Skills Quick Shortcut */}
          <TouchableOpacity
            style={[
              styles.skillsDiscoveryCard,
              { backgroundColor: theme.glassBg, borderColor: theme.glassBorder },
            ]}
            onPress={() => {
              onBrowseSkills();
              handleClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Explore AI skills"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.75}
          >
            <View style={[styles.skillIconCircle, { backgroundColor: theme.accentSoft }]}>
              <AppIcon name="sparkles" size={16} color={theme.accentPrimary} />
            </View>
            <View style={styles.skillsDiscoveryText}>
              <Text style={[styles.skillsDiscoveryTitle, { color: theme.textPrimary }]}>
                Explore Assistant Skills
              </Text>
              <Text style={[styles.skillsDiscoveryDescription, { color: theme.textSecondary }]}>
                Tools, system commands & automations
              </Text>
            </View>
            <AppIcon name="chevron-right" size={16} color={theme.textMuted} />
          </TouchableOpacity>

          {/* Grouped SectionList of Conversations */}
          <SectionList
            sections={groupedConversations}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[
              styles.listContent,
              groupedConversations.length === 0 && { flex: 1 },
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
              const timeDisplay = formatTimestamp(item.updatedAt);

              return (
                <TouchableOpacity
                  style={[
                    styles.itemCard,
                    {
                      backgroundColor: isActive ? theme.activeTabBg : 'transparent',
                      borderColor: isActive ? theme.accentPrimary : theme.borderMuted,
                    },
                    isActive && styles.activeItemCard,
                  ]}
                  onPress={() => handleSelect(item.id)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={`Conversation: ${item.title || 'Untitled'}. ${timeDisplay}`}
                >
                  {/* Left accent bar on active conversation */}
                  {isActive && (
                    <View
                      style={[
                        styles.activeIndicatorBar,
                        { backgroundColor: theme.accentPrimary },
                      ]}
                    />
                  )}

                  <View style={styles.cardMain}>
                    <View style={styles.cardHeader}>
                      <Text
                        style={[
                          styles.itemTitle,
                          {
                            color: isActive ? theme.accentPrimary : theme.textPrimary,
                            fontWeight: isActive ? '700' : '600',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text style={[styles.dateText, { color: theme.textMuted }]}>
                        {timeDisplay}
                      </Text>
                    </View>

                    <Text
                      style={[styles.snippetText, { color: theme.textSecondary }]}
                      numberOfLines={2}
                    >
                      {item.lastMessageSnippet || 'No messages yet'}
                    </Text>

                    <View style={styles.cardFooter}>
                      <View style={styles.messageBadge}>
                        <Text style={[styles.metaCount, { color: theme.textMuted }]}>
                          {item.messages.length} {item.messages.length === 1 ? 'message' : 'messages'}
                        </Text>
                      </View>

                      <View style={styles.cardActions}>
                        {/* Rename Action */}
                        <TouchableOpacity
                          style={styles.actionIconBtn}
                          onPress={() => handleOpenRename(item)}
                          accessibilityRole="button"
                          hitSlop={{ top: 13, bottom: 13, left: 13, right: 13 }}
                          accessibilityLabel="Rename conversation"
                        >
                          <AppIcon name="edit-3" size={14} color={theme.textMuted} />
                        </TouchableOpacity>

                        {/* Delete Action */}
                        <TouchableOpacity
                          style={styles.actionIconBtn}
                          onPress={() => handleConfirmDelete(item.id, item.title)}
                          accessibilityRole="button"
                          hitSlop={{ top: 13, bottom: 13, left: 13, right: 13 }}
                          accessibilityLabel="Delete conversation"
                        >
                          <AppIcon name="trash" size={14} color={theme.accentDanger + 'B0'} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              conversations.length === 0 ? (
                <EmptyState
                  icon={<AppIcon name="chat" size={28} color={theme.accentPrimary} />}
                  title="No chat history"
                  description="Your conversations are stored encrypted and locally on this device."
                  actionLabel="Start New Chat"
                  onAction={handleNewChatPress}
                />
              ) : (
                <View style={styles.noSearchResults}>
                  <AppIcon name="search" size={24} color={theme.textMuted} />
                  <Text style={[styles.noSearchText, { color: theme.textSecondary }]}>
                    No conversations match "{searchQuery}"
                  </Text>
                </View>
              )
            }
          />

          {/* Bottom Footer Actions */}
          {conversations.length > 0 && (
            <View style={[styles.footer, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={styles.clearAllBtn}
                onPress={handleConfirmClearAll}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Clear all chat history"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon name="trash" size={14} color={theme.accentDanger} />
                <Text style={[styles.clearAllText, { color: theme.accentDanger }]}>
                  Clear all chat history
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Transparent Floating Voice & Settings Buttons */}
          {(onOpenVoice || onOpenSettings) && (
            <View
              style={[
                styles.floatingNavContainer,
                { bottom: insets.bottom + DesignTokens.spacing.md },
              ]}
              pointerEvents="box-none"
            >
              {onOpenVoice && (
                <Pressable
                  onPress={() => handleClose(onOpenVoice)}
                  accessibilityRole="button"
                  accessibilityLabel="Open Voice Assistant"
                  accessibilityHint="Switch to hands-free voice mode"
                  accessibilityState={{ selected: activeTab === 'voice' }}
                  style={({ pressed }) => [
                    styles.floatingNavButton,
                    {
                      borderColor: activeTab === 'voice' ? theme.accentPrimary : theme.glassBorder,
                      backgroundColor: pressed
                        ? theme.glassBgSecondary
                        : activeTab === 'voice'
                          ? theme.activeTabBg
                          : theme.glassBgElevated,
                    },
                  ]}
                >
                  <AppIcon
                    name="mic"
                    size={21}
                    color={activeTab === 'voice' ? theme.accentPrimary : theme.textPrimary}
                    strokeWidth={2}
                  />
                </Pressable>
              )}

              {onOpenSettings && (
                <Pressable
                  onPress={() => handleClose(onOpenSettings)}
                  accessibilityRole="button"
                  accessibilityLabel="Open Settings"
                  accessibilityHint="Configure models, voice, privacy, and appearance"
                  accessibilityState={{ selected: activeTab === 'settings' }}
                  style={({ pressed }) => [
                    styles.floatingNavButton,
                    {
                      borderColor: activeTab === 'settings' ? theme.accentPrimary : theme.glassBorder,
                      backgroundColor: pressed
                        ? theme.glassBgSecondary
                        : activeTab === 'settings'
                          ? theme.activeTabBg
                          : theme.glassBgElevated,
                    },
                  ]}
                >
                  <AppIcon
                    name="settings"
                    size={21}
                    color={activeTab === 'settings' ? theme.accentPrimary : theme.textPrimary}
                    strokeWidth={2}
                  />
                </Pressable>
              )}
            </View>
          )}
        </Animated.View>
      </View>

      {/* Rename Conversation Dialog */}
      {editingConv && (
        <View style={styles.confirmationOverlay}>
          <TouchableOpacity
            style={styles.confirmationBackdrop}
            activeOpacity={1}
            onPress={() => setEditingConv(null)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss rename dialog"
          />
          <View
            style={[
              styles.confirmationDialog,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={[styles.confirmationIcon, { backgroundColor: theme.accentPrimary + '20' }]}>
              <AppIcon name="edit-3" size={20} color={theme.accentPrimary} />
            </View>
            <Text style={[styles.confirmationTitle, { color: theme.textPrimary }]}>
              Rename Conversation
            </Text>
            <Text style={[styles.confirmationDescription, { color: theme.textSecondary }]}>
              Enter a new title for this conversation.
            </Text>

            <TextInput
              style={[
                styles.renameInput,
                {
                  color: theme.textPrimary,
                  backgroundColor: theme.inputBg,
                  borderColor: theme.inputBorder,
                },
              ]}
              value={editTitleInput}
              onChangeText={setEditTitleInput}
              placeholder="Conversation title"
              placeholderTextColor={theme.textMuted}
              autoFocus={true}
              selectTextOnFocus={true}
            />

            <View style={styles.confirmationActions}>
              <TouchableOpacity
                style={[styles.confirmationButton, styles.cancelConfirmationButton, { borderColor: theme.border }]}
                onPress={() => setEditingConv(null)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Cancel rename"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.cancelConfirmationText, { color: theme.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmationButton, { backgroundColor: theme.accentPrimary }]}
                onPress={handleSaveRename}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Save new conversation title"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.deleteConfirmationText, { color: theme.primaryActionText }]}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Delete / Clear Confirmation Dialog */}
      {pendingConfirmation && (
        <View style={styles.confirmationOverlay}>
          <TouchableOpacity
            style={styles.confirmationBackdrop}
            activeOpacity={1}
            onPress={() => setPendingConfirmation(null)}
            accessibilityRole="button"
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
                accessibilityLabel="Cancel delete"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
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
                accessibilityLabel="Confirm delete"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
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
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  sheetContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderTopRightRadius: DesignTokens.borderRadius.xl,
    borderBottomRightRadius: DesignTokens.borderRadius.xl,
    borderRightWidth: 1,
    overflow: 'hidden',
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: DesignTokens.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    ...Typography.sectionTitle,
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.bold,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newChatWrapper: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
  },
  newChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: DesignTokens.borderRadius.md,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  newChatButtonText: {
    fontSize: FontSizes.base,
    fontWeight: FontWeights.bold,
    letterSpacing: LetterSpacings.wide,
    fontFamily: FontFamily.sans,
  },
  searchWrapper: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.sm + 4,
    paddingBottom: DesignTokens.spacing.xs,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: FontSizes.sub,
    fontFamily: FontFamily.sans,
    marginLeft: DesignTokens.spacing.sm,
    paddingVertical: 0,
  },
  skillsDiscoveryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.md,
    marginHorizontal: DesignTokens.spacing.lg,
    marginTop: DesignTokens.spacing.sm,
    marginBottom: DesignTokens.spacing.sm,
    padding: DesignTokens.spacing.md - 2,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  skillIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skillsDiscoveryText: {
    flex: 1,
  },
  skillsDiscoveryTitle: {
    ...Typography.bodyMedium,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
  },
  skillsDiscoveryDescription: {
    ...Typography.smallMeta,
    fontSize: FontSizes.xs,
    marginTop: 1,
  },
  listContent: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: 4,
    paddingBottom: DesignTokens.spacing.xl,
  },
  sectionHeader: {
    paddingVertical: 8,
    paddingTop: 12,
  },
  sectionHeaderText: {
    ...HistoryTypography.sectionHeader,
  },
  itemCard: {
    borderRadius: DesignTokens.borderRadius.md,
    padding: DesignTokens.spacing.md - 2,
    marginBottom: DesignTokens.spacing.sm,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  activeItemCard: {
    borderLeftWidth: 3,
  },
  activeIndicatorBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  cardMain: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemTitle: {
    ...HistoryTypography.itemTitle,
    flex: 1,
    marginRight: DesignTokens.spacing.sm,
  },
  dateText: {
    ...HistoryTypography.date,
  },
  snippetText: {
    ...HistoryTypography.snippet,
    marginBottom: 8,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingTop: 6,
  },
  messageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaCount: {
    ...Typography.smallMeta,
    fontSize: FontSizes.xs,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionIconBtn: {
    padding: 4,
  },
  noSearchResults: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.xl,
    gap: 8,
  },
  noSearchText: {
    fontSize: FontSizes.sub,
    textAlign: 'center',
    fontFamily: FontFamily.sans,
  },
  footer: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.sm + 2,
    paddingRight: DesignTokens.spacing.lg + 120,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
    minHeight: 56,
    justifyContent: 'center',
  },
  floatingNavContainer: {
    position: 'absolute',
    right: DesignTokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 5,
  },
  floatingNavButton: {
    width: 48,
    height: 48,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  clearAllText: {
    ...Typography.smallMeta,
    fontWeight: FontWeights.semibold,
    fontSize: FontSizes.sm,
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
    zIndex: 10,
  },
  confirmationBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  confirmationDialog: {
    width: '100%',
    maxWidth: 380,
    padding: DesignTokens.spacing.xl,
    borderRadius: DesignTokens.borderRadius.xl,
    borderWidth: 1,
    elevation: 14,
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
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
    ...HistoryTypography.dialogTitle,
    marginBottom: DesignTokens.spacing.xs,
  },
  confirmationDescription: {
    ...HistoryTypography.dialogDescription,
    lineHeight: LineHeights.md,
    marginBottom: DesignTokens.spacing.md,
  },
  renameInput: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm,
    fontSize: FontSizes.base,
    fontFamily: FontFamily.sans,
    marginBottom: DesignTokens.spacing.lg,
  },
  confirmationActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: DesignTokens.spacing.sm,
  },
  confirmationButton: {
    minWidth: 96,
    minHeight: 48,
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
    fontSize: FontSizes.base,
  },
  deleteConfirmationText: {
    ...Typography.bodyMedium,
    color: DesignTokens.colors.white,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.semibold,
  },
});
