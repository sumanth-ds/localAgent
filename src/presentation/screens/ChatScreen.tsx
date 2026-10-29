import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  Keyboard,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { ToolExecutionCard } from '../components/ToolExecutionCard';
import { useTheme } from '../../constants/DesignTokens';
import { Typography } from '../../constants/Typography';
import { AppIcon } from '../components/AppIcon';
import { NativeSpeechEngine, type STTState } from '../../engine/voice/NativeSpeechEngine';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

const orchestrator = new AIOrchestrator();
const speechEngine = NativeSpeechEngine.getInstance();

export const ChatScreen: React.FC = () => {
  const theme = useTheme();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg-1',
      role: 'assistant',
      content:
        'Hello! I am your private on-device assistant. All conversation and model reasoning stay strictly on your device.',
      timestamp: Date.now() - 60000,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isKeyboardVisible, setKeyboardVisible] = useState(false);
  const [sttState, setSttState] = useState<STTState>('IDLE');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const flatListRef = useRef<FlatList>(null);
  const { status, streamingResponse, recentToolInvocations } = useVoiceSessionStore();

  // Listen to keyboard visibility on Android to adjust composer positioning
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false)
    );

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Configure Speech-To-Text callbacks
  useEffect(() => {
    speechEngine.setCallbacks({
      onStateChange: (newState) => {
        setSttState(newState);
      },
      onPartialResult: (partial) => {
        setInputText(partial);
      },
      onFinalResult: (finalText) => {
        setInputText(finalText);
        setSttState('IDLE');
      },
      onError: (errMsg) => {
        // Soft errors (no match, no speech) just reset state — don't show permanent error
        if (errMsg.toLowerCase().includes('no speech') || errMsg.toLowerCase().includes('no match') || errMsg.toLowerCase().includes('no speech recognized')) {
          setSttState('IDLE');
          return;
        }
        setSttState('ERROR');
        console.warn('STT Error:', errMsg);
      },
    });

    return () => {
      speechEngine.stopListening();
      speechEngine.stopSpeaking();
    };
  }, []);

  const handleSend = async () => {
    if (!inputText.trim() || isGenerating) return;

    const prompt = inputText.trim();
    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsGenerating(true);

    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);

    try {
      const reply = await orchestrator.processUtterance(prompt);
      const assistantMsg: Message = {
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: reply || 'Action completed offline.',
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      const errorMsg: Message = {
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Error: ${err.message || 'Failed to complete local inference.'}`,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsGenerating(false);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  };

  const handleToggleMic = async () => {
    if (sttState === 'LISTENING' || sttState === 'RECORDING') {
      await speechEngine.stopListening();
    } else {
      await speechEngine.startListening();
    }
  };

  const handleToggleSpeak = async (msgId: string, text: string) => {
    if (speakingMessageId === msgId) {
      await speechEngine.stopSpeaking();
      setSpeakingMessageId(null);
    } else {
      setSpeakingMessageId(msgId);
      await speechEngine.speak(text);
      setSpeakingMessageId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header Bar */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <View style={styles.headerLeft}>
          <Text style={[Typography.pageTitle, { color: theme.textPrimary, fontSize: 20 }]}>
            Private Chat
          </Text>
          <Text style={[Typography.caption, { color: theme.textMuted }]}>
            100% on-device neural processing
          </Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: theme.activeTabBg }]}>
          <Text style={[Typography.statusBadge, { color: theme.accentSecondary }]}>
            {status === 'IDLE' ? '● READY (OFFLINE)' : `⚡ ${status}`}
          </Text>
        </View>
      </View>

      {/* Message List */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.messageList}
        renderItem={({ item }) => {
          const isUser = item.role === 'user';
          return (
            <View
              style={[
                styles.messageBubble,
                isUser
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
              <View style={styles.bubbleHeader}>
                <Text
                  style={[
                    Typography.statusBadge,
                    { color: isUser ? '#E0E7FF' : theme.accentPrimary },
                  ]}
                >
                  {isUser ? 'YOU' : 'AGENT'}
                </Text>
                {!isUser && (
                  <TouchableOpacity
                    onPress={() => handleToggleSpeak(item.id, item.content)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={styles.speakerBtn}
                    accessibilityLabel="Read aloud"
                  >
                    <AppIcon
                      name={speakingMessageId === item.id ? 'stop' : 'volume'}
                      size={16}
                      color={speakingMessageId === item.id ? theme.accentDanger : theme.textMuted}
                    />
                  </TouchableOpacity>
                )}
              </View>

              <Text
                style={[
                  Typography.body,
                  { color: isUser ? '#FFFFFF' : theme.textPrimary },
                ]}
              >
                {item.content}
              </Text>
            </View>
          );
        }}
      />

      {/* Live Streaming Bubble */}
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
          <View style={styles.liveHeader}>
            <ActivityIndicator size="small" color={theme.accentPrimary} />
            <Text style={[Typography.statusBadge, { color: theme.accentPrimary }]}>
              Generating locally ({status}):
            </Text>
          </View>
          <Text style={[Typography.body, { color: theme.textPrimary, marginTop: 4 }]}>
            {streamingResponse}
          </Text>
        </View>
      ) : null}

      {/* Latest Native Tool Execution Drawer */}
      {recentToolInvocations.length > 0 && (
        <View style={styles.toolTray}>
          <Text style={[Typography.sectionHeader, { color: theme.textSecondary, marginBottom: 4 }]}>
            Latest Native Tool Execution:
          </Text>
          <ToolExecutionCard record={recentToolInvocations[0]} />
        </View>
      )}

      {/* Persistent, Always-Visible Chat Input Composer Card */}
      <View
        style={[
          styles.composerContainer,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            // When keyboard is visible, dock tightly above it; when hidden, provide clearance above floating ModernBottomNav
            marginBottom: isKeyboardVisible ? 6 : 76,
          },
        ]}
      >
        <View
          style={[
            styles.inputCard,
            {
              backgroundColor: theme.inputBg,
              borderColor: sttState === 'RECORDING' || sttState === 'LISTENING' ? theme.accentPrimary : theme.inputBorder,
            },
          ]}
        >
          {/* Microphone Dictation Button */}
          <TouchableOpacity
            style={[
              styles.micBtn,
              (sttState === 'LISTENING' || sttState === 'RECORDING') && {
                backgroundColor: 'rgba(239, 68, 68, 0.2)',
              },
            ]}
            onPress={handleToggleMic}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Speak to type"
          >
            <AppIcon
              name="mic"
              size={20}
              color={
                sttState === 'LISTENING' || sttState === 'RECORDING'
                  ? theme.accentDanger
                  : theme.textSecondary
              }
              strokeWidth={2.2}
            />
          </TouchableOpacity>

          {/* Multiline TextInput */}
          <TextInput
            style={[
              Typography.input,
              styles.textInput,
              { color: theme.textPrimary },
            ]}
            placeholder={
              sttState === 'LISTENING' || sttState === 'RECORDING'
                ? 'Listening to your voice...'
                : 'Ask anything or issue a command...'
            }
            placeholderTextColor={theme.textMuted}
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={1000}
            editable={!isGenerating}
          />

          {/* Send Button */}
          <TouchableOpacity
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  inputText.trim().length > 0 && !isGenerating
                    ? theme.accentPrimary
                    : theme.surfaceElevated,
              },
            ]}
            onPress={handleSend}
            disabled={!inputText.trim() || isGenerating}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Send message"
          >
            {isGenerating ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <AppIcon
                name="send"
                size={18}
                color={inputText.trim().length > 0 ? '#FFFFFF' : theme.textMuted}
                strokeWidth={2.4}
              />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 64,
  },
  headerLeft: {
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  messageList: {
    padding: 16,
    paddingBottom: 24,
  },
  messageBubble: {
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    maxWidth: '86%',
  },
  userBubble: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  speakerBtn: {
    padding: 4,
    marginLeft: 12,
  },
  liveBubble: {
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 12,
    borderLeftWidth: 3,
    marginBottom: 10,
  },
  liveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolTray: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
  composerContainer: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    borderTopWidth: 1,
  },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1.5,
    paddingHorizontal: 6,
    paddingVertical: 4,
    minHeight: 52,
    gap: 6,
  },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    maxHeight: 110,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
