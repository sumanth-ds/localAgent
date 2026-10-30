import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import type { ChatMessageItem } from '../../state/useConversationStore';
import type { AgentActionPayload } from '../../types/agentControl';
import { ToolExecutionCard } from './ToolExecutionCard';
import { AgentActionCard } from './AgentActionCard';
import { AppIcon } from './AppIcon';

interface ChatMessageProps {
  message: ChatMessageItem;
  onRetry?: () => void;
  onConfirmAction?: (action: AgentActionPayload) => Promise<void>;
  onCancelAction?: (action: AgentActionPayload) => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onRetry,
  onConfirmAction,
  onCancelAction,
}) => {
  const theme = useTheme();
  const isUser = message.sender === 'user';

  return (
    <View style={[styles.wrapper, isUser ? styles.userWrapper : styles.assistantWrapper]}>
      <View style={[styles.container, isUser ? styles.userContainer : styles.assistantContainer]}>
        {/* 1. Inline Tool Execution Cards (along with chat flow) */}
        {!isUser && message.toolInvocations && message.toolInvocations.length > 0 && (
          <View style={styles.inlineToolGroup}>
            {message.toolInvocations.map((inv, idx) => (
              <View key={inv.id || idx} style={styles.inlineToolItem}>
                <ToolExecutionCard record={inv} />
              </View>
            ))}
          </View>
        )}

        {/* 2. Inline Agent Action Card (YouTube, WhatsApp, Phone, etc.) */}
        {!isUser && message.actionPayload && (
          <View style={styles.inlineActionContainer}>
            <AgentActionCard
              action={message.actionPayload}
              onConfirm={onConfirmAction ? () => onConfirmAction(message.actionPayload!) : undefined}
              onCancel={onCancelAction ? () => onCancelAction(message.actionPayload!) : undefined}
            />
          </View>
        )}

        {/* 3. Message Text Bubble */}
        {(message.text.trim().length > 0 || message.isStreaming) && (
          <View
            style={[
              styles.bubble,
              isUser
                ? [
                    styles.userBubble,
                    {
                      backgroundColor: theme.isDark ? '#20263E' : '#EEF2FF',
                      borderColor: theme.isDark ? '#313A5C' : '#C7D2FE',
                    },
                  ]
                : [
                    styles.assistantBubble,
                  ],
            ]}
          >
            <Text
              style={[
                styles.messageText,
                {
                  color: isUser
                    ? theme.isDark ? '#FFFFFF' : '#1E1B4B'
                    : theme.textPrimary,
                },
              ]}
            >
              {message.text}
              {message.isStreaming && (
                <Text style={{ color: theme.accentPrimary }}> ▋</Text>
              )}
            </Text>

          </View>
        )}
        {message.isError && onRetry && (
          <TouchableOpacity onPress={onRetry} style={styles.retryButton} accessibilityRole="button" accessibilityLabel="Retry response">
            <AppIcon name="refresh" size={15} color={theme.textSecondary} />
            <Text style={[styles.retryText, { color: theme.textSecondary }]}>Try again</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: DesignTokens.spacing.md,
    paddingHorizontal: DesignTokens.spacing.lg,
    flexDirection: 'row',
  },
  userWrapper: {
    justifyContent: 'flex-end',
  },
  assistantWrapper: {
    justifyContent: 'flex-start',
  },
  container: {
    maxWidth: '100%',
  },
  userContainer: {
    alignItems: 'flex-end',
    maxWidth: '88%',
  },
  assistantContainer: {
    flex: 1,
    width: '100%',
    alignItems: 'flex-start',
  },
  inlineToolGroup: {
    width: '100%',
    marginBottom: 6,
  },
  inlineToolItem: {
    marginBottom: 4,
  },
  inlineActionContainer: {
    width: '100%',
    marginBottom: 6,
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
  },
  userBubble: {
    borderBottomRightRadius: 6,
  },
  assistantBubble: {
    width: '100%',
    paddingHorizontal: 0,
    paddingVertical: 2,
  },
  messageText: {
    ...Typography.body,
    letterSpacing: 0.1,
  },
  retryButton: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8, alignSelf: 'flex-start', paddingHorizontal: 4 },
  retryText: { ...Typography.secondary, fontWeight: '500' },
});
