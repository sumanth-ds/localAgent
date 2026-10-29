import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ToastAndroid, Platform } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import type { ChatMessageItem } from '../../state/useConversationStore';
import type { AgentActionPayload } from '../../types/agentControl';
import { ToolExecutionCard } from './ToolExecutionCard';
import { AgentActionCard } from './AgentActionCard';

interface ChatMessageProps {
  message: ChatMessageItem;
  onConfirmAction?: (action: AgentActionPayload) => Promise<void>;
  onCancelAction?: (action: AgentActionPayload) => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onConfirmAction,
  onCancelAction,
}) => {
  const theme = useTheme();
  const isUser = message.sender === 'user';

  const handleCopy = () => {
    if (Platform.OS === 'android') {
      ToastAndroid.show('Message copied', ToastAndroid.SHORT);
    }
  };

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
          <TouchableOpacity
            activeOpacity={0.85}
            onLongPress={handleCopy}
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
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.cardBorder,
                    },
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

            <View style={styles.footerRow}>
              <Text
                style={[
                  styles.timeText,
                  { color: isUser ? (theme.isDark ? '#94A3B8' : '#6366F1') : theme.textMuted },
                ]}
              >
                {message.timestamp}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: DesignTokens.spacing.xs + 2,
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
    maxWidth: '92%',
  },
  userContainer: {
    alignItems: 'flex-end',
  },
  assistantContainer: {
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
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
  },
  userBubble: {
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    borderBottomLeftRadius: 4,
  },
  messageText: {
    ...Typography.body,
    letterSpacing: 0.1,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  timeText: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
});
