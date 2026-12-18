import React, { forwardRef, useCallback, useRef } from 'react';
import {
  ScrollView,
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { ChatMessage } from '../../../presentation/components/ChatMessage';
import { PromptSuggestions } from './PromptSuggestions';
import type { ChatMessageItem } from '../../../state/useConversationStore';
import type { AgentActionPayload, ContactCandidate } from '../../../types/agentControl';
import type { ToolDisplayAction } from '../../../types/tools';
import { DesignTokens, Typography, useTheme } from '../../../shared/theme';

const NEAR_BOTTOM_THRESHOLD_PX = 100;

export interface ChatMessageListProps {
  messages: ChatMessageItem[];
  activeAction: AgentActionPayload | null;
  actionHistory: AgentActionPayload[];
  onRetry: (prompt: string) => void;
  onConfirmAction: (messageId: string, action: AgentActionPayload) => Promise<void> | void;
  onCancelAction: (messageId: string, action: AgentActionPayload) => void;
  onSelectCandidate?: (messageId: string, action: AgentActionPayload, candidate: ContactCandidate) => Promise<void> | void;
  onToolAction?: (action: ToolDisplayAction) => void;
  onSelectSuggestion?: (prompt: string) => void;
  onNearBottomChange?: (isNearBottom: boolean) => void;
  hydrated?: boolean;
  storageError?: string | null;
  isGenerating?: boolean;
  keyboardVisible?: boolean;
  headerPaddingTop: number;
}

export const ChatMessageList = forwardRef<FlashListRef<ChatMessageItem>, ChatMessageListProps>(
  (
    {
      messages,
      activeAction,
      actionHistory,
      onRetry,
      onConfirmAction,
      onCancelAction,
      onSelectCandidate,
      onToolAction,
      onSelectSuggestion,
      onNearBottomChange,
      hydrated = true,
      storageError = null,
      isGenerating = false,
      keyboardVisible = false,
      headerPaddingTop,
    },
    ref
  ) => {
    const theme = useTheme();
    const isNearBottomRef = useRef(true);

    const handleScroll = useCallback(
      (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
        const distanceFromBottom =
          contentSize.height - layoutMeasurement.height - contentOffset.y;
        const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
        if (nearBottom !== isNearBottomRef.current) {
          isNearBottomRef.current = nearBottom;
          onNearBottomChange?.(nearBottom);
        }
      },
      [onNearBottomChange]
    );

    const renderItem = useCallback(
      ({ item }: { item: ChatMessageItem }) => {
        const resolvedAction = item.actionPayload
          ? activeAction?.id === item.actionPayload.id
            ? activeAction
            : actionHistory.find((action) => action.id === item.actionPayload?.id) ||
              item.actionPayload
          : undefined;

        const message =
          resolvedAction && resolvedAction !== item.actionPayload
            ? { ...item, actionPayload: resolvedAction }
            : item;

        return (
          <ChatMessage
            message={message}
            isGenerating={isGenerating}
            onRetry={onRetry}
            onConfirmAction={async (id, action) => {
              await onConfirmAction(id, action);
            }}
            onCancelAction={onCancelAction}
            onSelectCandidate={
              onSelectCandidate
                ? async (id, action, candidate) => {
                    await onSelectCandidate(id, action, candidate);
                  }
                : undefined
            }
            onToolAction={onToolAction}
          />
        );
      },
      [
        activeAction,
        actionHistory,
        isGenerating,
        onRetry,
        onConfirmAction,
        onCancelAction,
        onSelectCandidate,
        onToolAction,
      ]
    );

    const keyExtractor = useCallback((item: ChatMessageItem) => item.id, []);

    const getItemType = useCallback((item: ChatMessageItem) => {
      if (item.sender === 'user') return 'user';
      if (item.actionPayload) return 'assistant_action';
      return 'assistant';
    }, []);

    if (!hydrated) {
      return (
        <View style={[styles.centeredState, { paddingTop: headerPaddingTop }]}>
          <ActivityIndicator size="small" color={theme.accentPrimary} />
          <Text style={[styles.stateText, { color: theme.textSecondary }]}>
            Loading conversations…
          </Text>
        </View>
      );
    }

    if (storageError && messages.length === 0) {
      return (
        <View style={[styles.centeredState, { paddingTop: headerPaddingTop }]}>
          <Text style={[styles.stateText, { color: theme.accentDanger }]}>
            {storageError}
          </Text>
        </View>
      );
    }

    if (messages.length === 0) {
      return (
        <ScrollView
          style={styles.list}
          contentContainerStyle={[styles.emptyScrollContent, { paddingTop: headerPaddingTop }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <PromptSuggestions onSelectSuggestion={onSelectSuggestion} />
        </ScrollView>
      );
    }

    return (
      <FlashList
        ref={ref}
        data={messages}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        renderItem={renderItem}
        style={styles.list}
        contentContainerStyle={[styles.contentContainer, { paddingTop: headerPaddingTop }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onLayout={() => {
          if (keyboardVisible && isNearBottomRef.current && ref && typeof ref !== 'function' && ref.current) {
            try {
              ref.current.scrollToEnd({ animated: false });
            } catch {
              // Ignore transient layout scroll errors
            }
          }
        }}
        maintainVisibleContentPosition={{
          autoscrollToBottomThreshold: 0.2,
        }}
      />
    );
  }
);

ChatMessageList.displayName = 'ChatMessageList';

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.md,
  },
  emptyScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.md,
  },
  centeredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: DesignTokens.spacing.sm,
    paddingHorizontal: DesignTokens.spacing.lg,
  },
  stateText: {
    ...Typography.bodyMedium,
    textAlign: 'center',
  },
});
