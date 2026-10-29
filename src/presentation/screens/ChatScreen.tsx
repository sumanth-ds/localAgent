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
import { DesignTokens } from '../../constants/DesignTokens';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

const orchestrator = new AIOrchestrator();

export const ChatScreen: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg-1',
      role: 'assistant',
      content: 'Hello! I am your private on-device assistant. All conversation stays strictly on your device.',
      timestamp: Date.now() - 60000,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const { status, streamingResponse, recentToolInvocations } = useVoiceSessionStore();

  const handleSend = async () => {
    if (!inputText.trim()) return;

    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: inputText.trim(),
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    const prompt = inputText.trim();
    setInputText('');

    await orchestrator.processUtterance(prompt);

    const latestResponse = useVoiceSessionStore.getState().streamingResponse;
    const assistantMsg: Message = {
      id: `msg-${Date.now() + 1}`,
      role: 'assistant',
      content: latestResponse || 'Action processed offline.',
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, assistantMsg]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Private Chat</Text>
        <Text style={styles.statusIndicator}>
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
              item.role === 'user' ? styles.userBubble : styles.assistantBubble,
            ]}
          >
            <Text style={styles.roleLabel}>{item.role === 'user' ? 'You' : 'Agent'}</Text>
            <Text style={styles.messageText}>{item.content}</Text>
          </View>
        )}
      />

      {status !== 'IDLE' && streamingResponse ? (
        <View style={styles.liveBubble}>
          <Text style={styles.liveLabel}>Agent Generating ({status}):</Text>
          <Text style={styles.messageText}>{streamingResponse}</Text>
        </View>
      ) : null}

      {recentToolInvocations.length > 0 && (
        <View style={styles.toolTray}>
          <Text style={styles.toolTrayTitle}>Latest Native Tool Execution:</Text>
          <ToolExecutionCard record={recentToolInvocations[0]} />
        </View>
      )}

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.textInput}
          placeholder="Ask a question or issue a command..."
          placeholderTextColor={DesignTokens.colors.textMuted}
          value={inputText}
          onChangeText={setInputText}
          onSubmitEditing={handleSend}
        />
        <TouchableOpacity style={styles.sendButton} onPress={handleSend}>
          <Text style={styles.sendButtonText}>Send</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: DesignTokens.colors.borderDark,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  statusIndicator: {
    fontSize: 12,
    color: DesignTokens.colors.accentSecondary,
    fontWeight: '600',
  },
  messageList: {
    padding: 16,
  },
  messageBubble: {
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    maxWidth: '85%',
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: DesignTokens.colors.accentPrimary,
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderWidth: 1,
    borderColor: DesignTokens.colors.borderDark,
  },
  roleLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#E0E7FF',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  messageText: {
    fontSize: 14,
    color: DesignTokens.colors.textPrimary,
    lineHeight: 20,
  },
  liveBubble: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: DesignTokens.colors.accentPrimary,
    marginBottom: 8,
  },
  liveLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: DesignTokens.colors.accentPrimary,
    marginBottom: 4,
  },
  toolTray: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
  toolTrayTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: DesignTokens.colors.textSecondary,
    marginBottom: 4,
  },
  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: DesignTokens.colors.borderDark,
    backgroundColor: DesignTokens.colors.surfaceDark,
    gap: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: DesignTokens.colors.surfaceElevated,
    color: DesignTokens.colors.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    fontSize: 14,
  },
  sendButton: {
    backgroundColor: DesignTokens.colors.accentPrimary,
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
