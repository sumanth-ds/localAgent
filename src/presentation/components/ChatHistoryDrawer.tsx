import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  SectionList,
  TextInput,
  useWindowDimensions,
  Platform,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConversationStore, type Conversation } from '../../state/useConversationStore';
import { useTheme, Typography, HistoryTypography, DesignTokens, FontFamily, FontSizes, FontWeights, LineHeights } from '../../shared/theme';
import { triggerHaptic } from '../../shared/utils/haptics';
import { useReduceMotion } from '../../shared/ui/hooks/useReduceMotion';
import { AppIcon } from './AppIcon';
import { EmptyState } from './EmptyState';

interface ChatHistoryDrawerProps {
  visible: boolean;
  onClose: () => void;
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
  onOpenVoice: _onOpenVoice,
  onOpenSettings,
  activeTab: _activeTab = 'chat',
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
  } = useConversationStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [editingConv, setEditingConv] = useState<{ id: string; title: string } | null>(null);
  const [editTitleInput, setEditTitleInput] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState<
    { id: string; title: string } | null
  >(null);

  // ─── Smooth Reanimated 4 Drawer Slide & Fade Animations ────────────────────
  const reduceMotion = useReduceMotion();
  const slideX = useSharedValue(-drawerWidth);
  const [isRendered, setIsRendered] = useState(visible);
  const isClosingRef = useRef(false);

  const DRAWER_SPRING = useMemo(
    () => ({
      damping: 26,
      stiffness: 290,
      mass: 0.88,
      overshootClamping: true,
    }),
    []
  );

  const finishClose = useCallback((afterClose?: () => void) => {
    isClosingRef.current = false;
    setIsRendered(false);
    setIsSearchExpanded(false);
    setSearchQuery('');
    afterClose?.();
  }, []);

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      setIsRendered(true);
      if (reduceMotion) {
        slideX.value = 0;
      } else {
        slideX.value = -drawerWidth;
        slideX.value = withSpring(0, DRAWER_SPRING);
      }
    } else if (isRendered && !isClosingRef.current) {
      if (reduceMotion) {
        slideX.value = -drawerWidth;
        setIsRendered(false);
      } else {
        slideX.value = withTiming(
          -drawerWidth,
          { duration: 210, easing: Easing.in(Easing.cubic) },
          (finished) => {
            if (finished) {
              runOnJS(finishClose)();
            }
          }
        );
      }
    }
  }, [DRAWER_SPRING, drawerWidth, finishClose, isRendered, reduceMotion, slideX, visible]);

  const handleClose = useCallback(
    (afterClose?: () => void) => {
      if (isClosingRef.current) return;
      isClosingRef.current = true;
      if (reduceMotion) {
        slideX.value = -drawerWidth;
        isClosingRef.current = false;
        setIsRendered(false);
        onClose();
        afterClose?.();
        return;
      }
      slideX.value = withTiming(
        -drawerWidth,
        { duration: 200, easing: Easing.in(Easing.cubic) },
        (finished) => {
          if (finished) {
            runOnJS(onClose)();
            runOnJS(finishClose)(afterClose);
          }
        }
      );
    },
    [drawerWidth, finishClose, onClose, reduceMotion, slideX]
  );

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(slideX.value, [-drawerWidth, 0], [0, 1], Extrapolation.CLAMP),
  }));

  const drawerAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.value }],
  }));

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
    triggerHaptic('light');
    setActiveConversation(id);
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
    setPendingConfirmation({ id, title });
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
      visible={isRendered}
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
      <GestureHandlerRootView style={styles.overlay}>
        {/* Animated backdrop with fade */}
        <Animated.View style={[styles.backdrop, backdropAnimStyle]}>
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
            style={[
              styles.sheetContainer,
              {
                width: drawerWidth,
                backgroundColor: Platform.OS === 'ios' ? 'transparent' : theme.glassTintElevated,
                borderColor: theme.glassBorderStrong,
                paddingTop: insets.top + (Platform.OS === 'android' ? 8 : 4),
                paddingBottom: insets.bottom + 12,
              },
              drawerAnimStyle,
            ]}
          >
          {Platform.OS === 'ios' && (
            <>
              <BlurView
                intensity={DesignTokens.blur.elevated}
                tint={theme.isDark ? 'dark' : 'light'}
                style={StyleSheet.absoluteFill}
              />
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: theme.glassTintElevated }]}
              />
            </>
          )}
          <View
            pointerEvents="none"
            style={[styles.specularRim, { backgroundColor: theme.glassHighlight }]}
          />
          {/* Header Row */}
          <View style={[styles.headerRow, { borderBottomColor: theme.glassBorder }]}>
            <View style={styles.headerLeft}>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                History
              </Text>
            </View>

            <View style={styles.headerActions}>
              {conversations.length > 0 && (
                <TouchableOpacity
                  style={[
                    styles.headerIconBtn,
                    {
                      backgroundColor: isSearchExpanded ? theme.activeTabBg : theme.glassBgSecondary,
                      borderColor: isSearchExpanded ? theme.accentPrimary : theme.glassBorder,
                      borderWidth: 1,
                    },
                  ]}
                  onPress={() => {
                    triggerHaptic('light');
                    setIsSearchExpanded((prev) => {
                      if (prev) {
                        setSearchQuery('');
                      }
                      return !prev;
                    });
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Search chat history"
                >
                  <AppIcon
                    name="search"
                    size={16}
                    color={isSearchExpanded ? theme.accentPrimary : theme.textSecondary}
                  />
                </TouchableOpacity>
              )}

              {onOpenSettings && (
                <TouchableOpacity
                  style={[
                    styles.headerIconBtn,
                    {
                      backgroundColor: theme.glassBgSecondary,
                      borderColor: theme.glassBorder,
                      borderWidth: 1,
                    },
                  ]}
                  onPress={() => {
                    triggerHaptic('light');
                    handleClose(onOpenSettings);
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Open Settings"
                  accessibilityHint="Configure models, voice, privacy, and appearance"
                >
                  <AppIcon name="settings" size={16} color={theme.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Expandable Search Bar */}
          {conversations.length > 0 && isSearchExpanded && (
            <View style={styles.searchWrapper}>
              <View
                style={[
                  styles.searchBar,
                  {
                    backgroundColor: theme.glassTintSecondary,
                    borderColor: theme.glassBorderStrong,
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
                  autoFocus={true}
                />
                <TouchableOpacity
                  onPress={() => {
                    triggerHaptic('light');
                    setSearchQuery('');
                    setIsSearchExpanded(false);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close search"
                >
                  <AppIcon name="close" size={14} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            </View>
          )}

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
          </Animated.View>
      {/* Rename Conversation Dialog */}
      {editingConv && (
        <View style={styles.confirmationOverlay}>
          <TouchableOpacity
            style={[styles.confirmationBackdrop, { backgroundColor: theme.glassOverlay }]}
            activeOpacity={1}
            onPress={() => setEditingConv(null)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss rename dialog"
          />
          <View
            style={[
              styles.confirmationDialog,
              {
                backgroundColor: theme.glassTintElevated,
                borderColor: theme.glassBorderStrong,
                overflow: 'hidden',
              },
            ]}
          >
            <View
              pointerEvents="none"
              style={[styles.specularRim, { backgroundColor: theme.glassHighlight }]}
            />
            <View style={styles.confirmationHeader}>
              <View style={[styles.confirmationIcon, { backgroundColor: theme.accentPrimary + '20' }]}>
                <AppIcon name="edit-3" size={18} color={theme.accentPrimary} />
              </View>
              <Text style={[styles.confirmationTitle, { color: theme.textPrimary }]}>
                Rename Conversation
              </Text>
            </View>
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
            style={[styles.confirmationBackdrop, { backgroundColor: theme.glassOverlay }]}
            activeOpacity={1}
            onPress={() => setPendingConfirmation(null)}
            accessibilityRole="button"
            accessibilityLabel="Cancel confirmation"
          />
          <View
            style={[
              styles.confirmationDialog,
              {
                backgroundColor: theme.glassTintElevated,
                borderColor: theme.glassBorderStrong,
                overflow: 'hidden',
              },
            ]}
            accessibilityRole="alert"
          >
            <View
              pointerEvents="none"
              style={[styles.specularRim, { backgroundColor: theme.glassHighlight }]}
            />
            <View style={styles.confirmationHeader}>
              <View style={[styles.confirmationIcon, { backgroundColor: theme.accentDanger + '20' }]}>
                <AppIcon name="trash" size={18} color={theme.accentDanger} />
              </View>
              <Text style={[styles.confirmationTitle, { color: theme.textPrimary }]}>
                Delete this conversation?
              </Text>
            </View>
            <Text style={[styles.confirmationDescription, { color: theme.textSecondary }]}>
              {`“${pendingConfirmation.title}” and its messages will be permanently removed from this device.`}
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
                  deleteConversation(pendingConfirmation.id);
                  setPendingConfirmation(null);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Confirm delete"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.deleteConfirmationText}>
                  Delete chat
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    zIndex: 1,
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
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
  },
  sheetTitle: {
    ...Typography.sectionTitle,
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.bold,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrapper: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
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
  confirmationOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: DesignTokens.spacing.lg,
    zIndex: 10,
  },
  confirmationBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  confirmationDialog: {
    width: '100%',
    maxWidth: 360,
    padding: DesignTokens.spacing.lg,
    borderRadius: DesignTokens.borderRadius.xl,
    borderWidth: 1,
    elevation: 10,
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
  },
  confirmationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm + 2,
    marginBottom: DesignTokens.spacing.sm,
  },
  confirmationIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmationTitle: {
    ...HistoryTypography.dialogTitle,
    flex: 1,
  },
  confirmationDescription: {
    ...HistoryTypography.dialogDescription,
    lineHeight: LineHeights.md,
    marginBottom: DesignTokens.spacing.lg,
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
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.sm + 2,
  },
  confirmationButton: {
    flex: 1,
    minWidth: 110,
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
