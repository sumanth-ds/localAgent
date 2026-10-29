import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { ToolExecutionCard } from '../components/ToolExecutionCard';
import { useTheme } from '../../constants/DesignTokens';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

const orchestrator = new AIOrchestrator();

export const ChatScreen: React.FC = () => {
  const theme = useTheme();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg-1',
      role: 'assistant',
      content:
        'Hello! I am your private on-device assistant. All conversation stays strictly on your device.',
      timestamp: Date.now() - 60000,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const { status, streamingResponse, recentToolInvocations } = useVoiceSessionStore();

  const handleSend = async () => {
    if (!inputText.trim()) return;

    const prompt = inputText.trim();
    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');

    const reply = await orchestrator.processUtterance(prompt);

    const assistantMsg: Message = {
      id: `msg-${Date.now() + 1}`,
      role: 'assistant',
      content: reply || 'Action completed offline.',
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, assistantMsg]);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.textPrimary }]}>Private Chat</Text>
        <Text style={[styles.statusIndicator, { color: theme.accentSecondary }]}>
          {status === 'IDLE' ? '🟢 Ready (Offline)' : `⚡ ${status}`}
        </Text>
      </View>

      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.messageList}
        renderItem={({ item }) => (
          <View
            style={[
              styles.messageBubble,
              item.role === 'user'
                ? [styles.userBubble, { backgroundColor: theme.accentPrimary }]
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
                styles.roleLabel,
                { color: item.role === 'user' ? '#E0E7FF' : theme.accentPrimary },
              ]}
            >
              {item.role === 'user' ? 'You' : 'Agent'}
            </Text>
            <Text
              style={[
                styles.messageText,
                { color: item.role === 'user' ? '#FFFFFF' : theme.textPrimary },
              ]}
            >
              {item.content}
            </Text>
          </View>
        )}
      />

      {status !== 'IDLE' && streamingResponse && !streamingResponse.trim().startsWith('{') ? (
        <View
          style={[
            styles.liveBubble,
            {
              backgroundColor: theme.surfaceElevated,
              borderLeftColor: theme.accentPrimary,
            },
          ]}
        >
          <Text style={[styles.liveLabel, { color: theme.accentPrimary }]}>
            Agent Generating ({status}):
          </Text>
          <Text style={[styles.messageText, { color: theme.textPrimary }]}>
            {streamingResponse}
          </Text>
        </View>
      ) : null}

      {recentToolInvocations.length > 0 && (
        <View style={styles.toolTray}>
          <Text style={[styles.toolTrayTitle, { color: theme.textSecondary }]}>
            Latest Native Tool Execution:
          </Text>
          <ToolExecutionCard record={recentToolInvocations[0]} />
        </View>
      )}

      <View
        style={[
          styles.inputContainer,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
          },
        ]}
      >
        <TextInput
          style={[
            styles.textInput,
            {
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              borderColor: theme.border,
            },
          ]}
          placeholder="Ask a question or issue a command..."
          placeholderTextColor={theme.textMuted}
          value={inputText}
          onChangeText={setInputText}
          onSubmitEditing={handleSend}
        />
        <TouchableOpacity
          style={[styles.sendButton, { backgroundColor: theme.accentPrimary }]}
          onPress={handleSend}
          activeOpacity={0.7}
        >
          <Text style={styles.sendButtonText}>Send</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  statusIndicator: {
    fontSize: 12,
    fontWeight: '700',
  },
  messageList: {
    padding: 16,
    paddingBottom: 24,
  },
  messageBubble: {
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    maxWidth: '85%',
  },
  userBubble: {
    alignSelf: 'flex-end',
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    borderWidth: 1,
  },
  roleLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  liveBubble: {
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    marginBottom: 8,
  },
  liveLabel: {
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 4,
  },
  toolTray: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
  toolTrayTitle: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    marginBottom: 80, // Clearance above floating ModernBottomNav
    borderTopWidth: 1,
    gap: 8,
  },
  textInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    fontSize: 14,
  },
  sendButton: {
    paddingHorizontal: 18,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
