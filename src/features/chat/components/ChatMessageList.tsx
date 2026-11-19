import React, { forwardRef, useCallback } from 'react';
import { FlatList, ScrollView, StyleSheet } from 'react-native';
import { ChatMessage } from '../../../presentation/components/ChatMessage';
import { PromptSuggestions } from './PromptSuggestions';
import type { ChatMessageItem } from '../../../state/useConversationStore';
import type { AgentActionPayload } from '../../../types/agentControl';
import type { ToolDisplayAction } from '../../../types/tools';
import { DesignTokens } from '../../../shared/theme';

export interface ChatMessageListProps {
  messages: ChatMessageItem[];
  activeAction: AgentActionPayload | null;
  actionHistory: AgentActionPayload[];
  onRetry: (prompt: string) => void;
  onConfirmAction: (messageId: string, action: AgentActionPayload) => Promise<void> | void;
  onCancelAction: (messageId: string, action: AgentActionPayload) => void;
  onSelectSuggestion: (text: string) => void;
  onToolAction?: (action: ToolDisplayAction) => void;
  headerPaddingTop: number;
}

export const ChatMessageList = forwardRef<FlatList, ChatMessageListProps>(
  (
    {
      messages,
      activeAction,
      actionHistory,
      onRetry,
      onConfirmAction,
      onCancelAction,
      onSelectSuggestion,
      onToolAction,
      headerPaddingTop,
    },
    ref
  ) => {
    const renderItem = useCallback(
      ({ item }: { item: ChatMessageItem }) => {
        const resolvedAction = item.actionPayload
          ? activeAction?.id === item.actionPayload.id
            ? activeAction
            : actionHistory.find((action) => action.id === item.actionPayload?.id) || item.actionPayload
          : undefined;

        const message =
          resolvedAction && resolvedAction !== item.actionPayload
            ? { ...item, actionPayload: resolvedAction }
            : item;

        return (
          <ChatMessage
            message={message}
            onRetry={onRetry}
            onConfirmAction={async (id, action) => {
              await onConfirmAction(id, action);
            }}
            onCancelAction={onCancelAction}
            onToolAction={onToolAction}
          />
        );
      },
      [activeAction, actionHistory, onRetry, onConfirmAction, onCancelAction, onToolAction]
    );

    const keyExtractor = useCallback((item: ChatMessageItem) => item.id, []);

    if (messages.length === 0) {
      return (
        <ScrollView
          style={styles.list}
          contentContainerStyle={[
            styles.emptyScrollContent,
            { paddingTop: headerPaddingTop },
          ]}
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
      <FlatList
        ref={ref}
        data={messages}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        style={styles.list}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingTop: headerPaddingTop },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        maintainVisibleContentPosition={{
          minIndexForVisible: 0,
        }}
        initialNumToRender={15}
        maxToRenderPerBatch={10}
        windowSize={11}
        removeClippedSubviews={false}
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
    flexGrow: 1,
  },
  emptyScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.md,
  },
});
