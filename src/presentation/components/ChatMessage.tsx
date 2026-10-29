import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ToastAndroid, Platform } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import type { ChatMessageItem } from '../../state/useConversationStore';

interface ChatMessageProps {
  message: ChatMessageItem;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({ message }) => {
  const theme = useTheme();
  const isUser = message.sender === 'user';

  const handleCopy = () => {
    if (Platform.OS === 'android') {
      ToastAndroid.show('Message copied', ToastAndroid.SHORT);
    }
  };

  return (
    <View style={[styles.wrapper, isUser ? styles.userWrapper : styles.assistantWrapper]}>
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
  bubble: {
    maxWidth: '84%',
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
