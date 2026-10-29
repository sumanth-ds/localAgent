import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { ToolExecutionCard } from '../components/ToolExecutionCard';
import { useTheme } from '../../constants/DesignTokens';
import { Typography } from '../../constants/Typography';
import { AppIcon } from '../components/AppIcon';
import { NativeSpeechEngine, type STTState } from '../../engine/voice/NativeSpeechEngine';

// ─── Constants ───────────────────────────────────────────────────────────────
// Height of the floating bottom nav pill (paddingTop 8 + pill 60 + system inset).
// This reserves space so the composer never slides behind the nav bar.
const BOTTOM_NAV_CLEARANCE = 80;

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
  const insets = useSafeAreaInsets();

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg-init',
      role: 'assistant',
      content:
        'Hello! I am your private on-device assistant. All conversation and model reasoning stay strictly on your device.',
      timestamp: Date.now() - 60000,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sttState, setSttState] = useState<STTState>('IDLE');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const flatListRef = useRef<FlatList>(null);

  // Read only the fields we need from the store — avoids subscribing to all
  const status = useVoiceSessionStore((s) => s.status);
  const streamingResponse = useVoiceSessionStore((s) => s.streamingResponse);
  const recentToolInvocations = useVoiceSessionStore((s) => s.recentToolInvocations);

  // ─── STT Callbacks — stable refs, no re-registration on every render ───────
  useEffect(() => {
    // Reset STT state on screen mount so navigating to Chat never auto-activates mic
    setSttState('IDLE');
    speechEngine.stopListening().catch(() => {});

    speechEngine.setCallbacks({
      onStateChange: (newState) => setSttState(newState),
      onPartialResult: (partial) => setInputText(partial),
      onFinalResult: (finalText) => {
        setInputText(finalText);
        setSttState('IDLE');
      },
      onError: (errMsg) => {
        const lower = errMsg.toLowerCase();
        if (
          lower.includes('no speech') ||
          lower.includes('no match') ||
          lower.includes('no speech recognized')
        ) {
          setSttState('IDLE');
          return;
        }
        setSttState('ERROR');
        console.warn('[STT]', errMsg);
      },
    });

    return () => {
      speechEngine.stopListening().catch(() => {});
      speechEngine.stopSpeaking().catch(() => {});
    };
  }, []); // empty deps — callbacks use setState setters which are stable

  // ─── Scroll to bottom when messages update ──────────────────────────────────
  const scrollToBottom = useCallback(() => {
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  // ─── Send handler ───────────────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    const prompt = inputText.trim();
    if (!prompt || isGenerating) return;

    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsGenerating(true);
    scrollToBottom();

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
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now() + 1}`,
          role: 'assistant',
          content: `Error: ${err.message || 'Failed to complete local inference.'}`,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsGenerating(false);
      scrollToBottom();
    }
  }, [inputText, isGenerating, scrollToBottom]);

  // ─── Mic toggle ─────────────────────────────────────────────────────────────
  const handleToggleMic = useCallback(async () => {
    if (sttState === 'LISTENING' || sttState === 'RECORDING') {
      await speechEngine.stopListening();
    } else {
      await speechEngine.startListening();
    }
  }, [sttState]);

  // ─── TTS toggle ─────────────────────────────────────────────────────────────
  const handleToggleSpeak = useCallback(
    async (msgId: string, text: string) => {
      if (speakingMessageId === msgId) {
        await speechEngine.stopSpeaking();
        setSpeakingMessageId(null);
      } else {
        setSpeakingMessageId(msgId);
        await speechEngine.speak(text);
        setSpeakingMessageId(null);
      }
    },
    [speakingMessageId],
  );

  // ─── Message renderer (memoised) ────────────────────────────────────────────
  const renderItem = useCallback(
    ({ item }: { item: Message }) => {
      const isUser = item.role === 'user';
      return (
        <View
          style={[
            styles.messageBubble,
            isUser
              ? [styles.userBubble, { backgroundColor: theme.accentPrimary }]
              : [styles.assistantBubble, { backgroundColor: theme.card, borderColor: theme.cardBorder }],
          ]}
        >
          <View style={styles.bubbleHeader}>
            <Text style={[Typography.statusBadge, { color: isUser ? '#E0E7FF' : theme.accentPrimary }]}>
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
          <Text style={[Typography.body, { color: isUser ? '#FFFFFF' : theme.textPrimary }]}>
            {item.content}
          </Text>
        </View>
      );
    },
    [theme, speakingMessageId, handleToggleSpeak],
  );

  const isMicActive = sttState === 'LISTENING' || sttState === 'RECORDING';
  const canSend = !!inputText.trim() && !isGenerating;

  // ─── Layout ──────────────────────────────────────────────────────────────────
  // Architecture:
  //   SafeAreaView (top/sides only, set in AppNavigator)
  //   └── View flex:1  [ChatScreen root]
  //       └── KeyboardAvoidingView flex:1  behavior="height" (Android adjustResize does the rest)
  //           ├── Header (fixed height)
  //           ├── FlatList flex:1  (absorbs remaining space)
  //           ├── Live bubble (conditional, zero height when absent)
  //           ├── Tool tray  (conditional)
  //           └── Composer  (always at bottom, no absolute positioning)
  //
  // The BOTTOM_NAV_CLEARANCE paddingBottom on KeyboardAvoidingView ensures the
  // composer floats above the absolute-positioned floating nav pill.
  // When the keyboard opens, adjustResize shrinks the window and
  // KeyboardAvoidingView behavior="height" reduces its own height so the
  // composer stays glued to the top of the keyboard — no manual listener needed.

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={styles.kavFlex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        // keyboardVerticalOffset keeps the composer above any header chrome.
        // 0 is correct here because the header is inside the KAV, not outside.
        keyboardVerticalOffset={0}
      >
        {/* ── Header ─────────────────────────────────────────────────────────── */}
        <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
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

        {/* ── Message list — flex:1 fills remaining height ─────────────────── */}
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.messageList}
          // Keep last item visible when new messages arrive
          onContentSizeChange={scrollToBottom}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />

        {/* ── Live streaming bubble ─────────────────────────────────────────── */}
        {status !== 'IDLE' && streamingResponse && !streamingResponse.trim().startsWith('{') ? (
          <View
            style={[
              styles.liveBubble,
              { backgroundColor: theme.surfaceElevated, borderLeftColor: theme.accentPrimary },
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

        {/* ── Latest native tool execution drawer ──────────────────────────── */}
        {recentToolInvocations.length > 0 && (
          <View style={styles.toolTray}>
            <Text style={[Typography.sectionHeader, { color: theme.textSecondary, marginBottom: 4 }]}>
              Latest Native Tool Execution:
            </Text>
            <ToolExecutionCard record={recentToolInvocations[0]} />
          </View>
        )}

        {/* ── Composer — always at the very bottom of the KAV ─────────────── */}
        <View
          style={[
            styles.composerContainer,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              // Reserve space above the floating bottom nav pill.
              // This is the ONLY place we apply this offset — no duplication.
              paddingBottom: BOTTOM_NAV_CLEARANCE + Math.max(insets.bottom - 8, 0),
            },
          ]}
        >
          <View
            style={[
              styles.inputCard,
              {
                backgroundColor: theme.inputBg,
                borderColor: isMicActive ? theme.accentPrimary : theme.inputBorder,
              },
            ]}
          >
            {/* Mic button */}
            <TouchableOpacity
              style={[styles.micBtn, isMicActive && styles.micBtnActive]}
              onPress={handleToggleMic}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Speak to type"
            >
              <AppIcon
                name="mic"
                size={20}
                color={isMicActive ? theme.accentDanger : theme.textSecondary}
                strokeWidth={2.2}
              />
            </TouchableOpacity>

            {/* Text field */}
            <TextInput
              style={[Typography.input, styles.textInput, { color: theme.textPrimary }]}
              placeholder={isMicActive ? 'Listening to your voice...' : 'Ask anything or issue a command...'}
              placeholderTextColor={theme.textMuted}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={1000}
              editable={!isGenerating}
              // Prevent keyboard from dismissing on submit
              blurOnSubmit={false}
              onSubmitEditing={handleSend}
            />

            {/* Send button */}
            <TouchableOpacity
              style={[styles.sendBtn, { backgroundColor: canSend ? theme.accentPrimary : theme.surfaceElevated }]}
              onPress={handleSend}
              disabled={!canSend}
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
                  color={canSend ? '#FFFFFF' : theme.textMuted}
                  strokeWidth={2.4}
                />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // KeyboardAvoidingView must be flex:1 so it fills the root and
  // can shrink when the keyboard opens (behavior="height").
  kavFlex: {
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
    paddingBottom: 8,
    flexGrow: 1,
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
    marginBottom: 6,
    padding: 12,
    borderRadius: 12,
    borderLeftWidth: 3,
  },
  liveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolTray: {
    marginHorizontal: 16,
    marginBottom: 6,
  },
  composerContainer: {
    paddingHorizontal: 12,
    paddingTop: 8,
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
  micBtnActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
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
