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
  Modal,
  Image,
} from 'react-native';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useConversationStore } from '../../state/useConversationStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { AppIcon } from '../components/AppIcon';
import { ScreenHeader } from '../components/ScreenHeader';
import { ChatMessage } from '../components/ChatMessage';
import { EmptyState } from '../components/EmptyState';
import { VoiceStatusBanner } from '../components/VoiceStatusBanner';
import { ToolExecutionCard } from '../components/ToolExecutionCard';
import { ChatHistoryDrawer } from '../components/ChatHistoryDrawer';
import { PrivacyBadge } from '../components/PrivacyBadge';
import { SkillShortcutBar } from '../components/SkillShortcutBar';
import { AgentActionCard } from '../components/AgentActionCard';
import { SkillsHubScreen } from './skills/SkillsHubScreen';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { NativeSpeechEngine, type STTState } from '../../engine/voice/NativeSpeechEngine';

const orchestrator = new AIOrchestrator();
const speechEngine = NativeSpeechEngine.getInstance();

const PROMPT_SUGGESTIONS = [
  'What tools can you run offline on this device?',
  'Explain quantum computing in two simple sentences.',
  'Write a short polite meeting reminder.',
  'What is artificial intelligence?',
];

export const ChatScreen: React.FC = () => {
  const theme = useTheme();

  const {
    conversations,
    activeMessages,
    addMessage,
    updateStreamingMessage,
    finalizeStreamingMessage,
    createConversation,
  } = useConversationStore();

  const [inputText, setInputText] = useState('');
  const [sttState, setSttState] = useState<STTState>('IDLE');
  const [isGenerating, setIsGenerating] = useState(false);
  const [historyDrawerVisible, setHistoryDrawerVisible] = useState(false);
  const [skillsHubVisible, setSkillsHubVisible] = useState(false);

  const flatListRef = useRef<FlatList>(null);

  const status = useVoiceSessionStore((s) => s.status);
  const recentToolInvocations = useVoiceSessionStore((s) => s.recentToolInvocations);
  const activeAction = useAgentActionStore((s) => s.activeAction);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  // ─── STT Callbacks ────────────────────────────────────────────────────────
  useEffect(() => {
    setSttState('IDLE');
    if (speechEngine.getState() !== 'IDLE') {
      speechEngine.stopListening().catch(() => {});
    }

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
      },
    });

    return () => {
      if (speechEngine.getState() !== 'IDLE') {
        speechEngine.stopListening().catch(() => {});
      }
      speechEngine.stopSpeaking().catch(() => {});
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
  }, []);

  // ─── Send handler with streaming local inference ─────────────────────────
  const handleSend = useCallback(
    async (textOverride?: string) => {
      const prompt = (textOverride || inputText).trim();
      if (!prompt || isGenerating) return;

      // 1. Add user message
      addMessage({
        sender: 'user',
        text: prompt,
      });

      if (!textOverride) {
        setInputText('');
      }
      setIsGenerating(true);
      scrollToBottom();

      // 2. Add assistant placeholder for streaming
      addMessage({
        sender: 'assistant',
        text: '',
        isStreaming: true,
      });
      scrollToBottom();

      try {
        const reply = await orchestrator.processUtterance(prompt);
        finalizeStreamingMessage(reply || 'Action completed offline.');
      } catch (err: any) {
        finalizeStreamingMessage(`Error: ${err.message || 'Local inference failed.'}`);
      } finally {
        setIsGenerating(false);
        scrollToBottom();
      }
    },
    [inputText, isGenerating, addMessage, finalizeStreamingMessage, scrollToBottom],
  );

  // ─── Mic toggle ──────────────────────────────────────────────────────────
  const handleToggleMic = useCallback(async () => {
    if (sttState === 'LISTENING' || sttState === 'RECORDING') {
      await speechEngine.stopListening();
    } else {
      await speechEngine.startListening();
    }
  }, [sttState]);

  const isMicActive = sttState === 'LISTENING' || sttState === 'RECORDING';
  const canSend = !!inputText.trim() && !isGenerating;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={styles.kavFlex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {/* Top Header with Embedded History Drawer Access */}
        <View style={[styles.headerBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity
            style={[styles.headerBtn, { backgroundColor: theme.surfaceElevated }]}
            onPress={() => setHistoryDrawerVisible(true)}
            activeOpacity={0.7}
            accessibilityLabel="Open chat history"
          >
            <AppIcon name="history" size={19} color={theme.textPrimary} />
            {conversations.length > 0 && (
              <View style={[styles.historyCountBadge, { backgroundColor: theme.accentPrimary }]}>
                <Text style={styles.historyCountText}>{conversations.length}</Text>
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Image
              source={require('../../../assets/kvoice.png')}
              style={styles.headerLogo}
              resizeMode="contain"
            />
            <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Private AI</Text>
            <PrivacyBadge label="On-device" />
          </View>

          <View style={styles.headerRightActions}>
            <TouchableOpacity
              style={[styles.headerBtn, { backgroundColor: theme.surfaceElevated }]}
              onPress={() => setSkillsHubVisible(true)}
              activeOpacity={0.7}
              accessibilityLabel="Open 14 Skills Hub"
            >
              <AppIcon name="apps" size={18} color={theme.accentPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.headerBtn, { backgroundColor: theme.surfaceElevated }]}
              onPress={() => createConversation()}
              activeOpacity={0.7}
              accessibilityLabel="Start new conversation"
            >
              <AppIcon name="plus" size={19} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        <VoiceStatusBanner
          status={status}
          onCancel={() => {
            speechEngine.stopSpeaking();
            useVoiceSessionStore.getState().setStatus('IDLE');
          }}
        />

        {/* Message list */}
        <FlatList
          ref={flatListRef}
          data={activeMessages}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ChatMessage message={item} />}
          contentContainerStyle={[
            styles.listContent,
            activeMessages.length === 0 && { flex: 1 },
          ]}
          ListEmptyComponent={
            <EmptyState
              icon={<AppIcon name="sparkles" size={30} color={theme.accentPrimary} />}
              title="Your Private AI"
              description="Talk freely. All language reasoning and memory stay strictly on your phone."
              suggestions={PROMPT_SUGGESTIONS}
              onSelectSuggestion={(s) => handleSend(s)}
            />
          }
          showsVerticalScrollIndicator={false}
          onContentSizeChange={scrollToBottom}
          keyboardDismissMode="on-drag"
        />

        {/* Tool Tray (if active) */}
        {recentToolInvocations.length > 0 && (
          <View style={styles.toolTray}>
            {recentToolInvocations.slice(-1).map((inv, idx) => (
              <ToolExecutionCard
                key={inv.id || idx}
                record={inv}
              />
            ))}
          </View>
        )}

        {/* Real-time Agent Action Card (YouTube, WhatsApp, Telegram, etc.) */}
        {activeAction && (
          <View style={styles.actionCardTray}>
            <AgentActionCard
              action={activeAction}
              onConfirm={async () => {
                await executePendingAction();
              }}
              onCancel={() => {
                cancelPendingAction();
              }}
            />
          </View>
        )}

        {/* 14 Skills Shortcut Bar */}
        <SkillShortcutBar
          onSelectShortcut={(prompt) => {
            setInputText(prompt);
          }}
          onOpenSkillsHub={() => setSkillsHubVisible(true)}
        />

        {/* Composer Bar */}
        <View
          style={[
            styles.composerContainer,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.cardBorder,
            },
          ]}
        >
          <View
            style={[
              styles.inputWrapper,
              {
                backgroundColor: theme.inputBg,
                borderColor: isMicActive ? theme.accentSecondary : theme.inputBorder,
              },
            ]}
          >
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.textPrimary,
                  fontFamily: Typography.body.fontFamily,
                },
              ]}
              value={inputText}
              onChangeText={setInputText}
              placeholder={isMicActive ? 'Listening to your voice...' : 'Type a message...'}
              placeholderTextColor={theme.textMuted}
              multiline
              maxLength={1000}
              returnKeyType="send"
              onSubmitEditing={() => canSend && handleSend()}
              blurOnSubmit={false}
              accessibilityLabel="Message input"
            />

            {/* Mic Button */}
            <TouchableOpacity
              onPress={handleToggleMic}
              style={[
                styles.micButton,
                isMicActive && {
                  backgroundColor: theme.accentSecondary,
                },
              ]}
              activeOpacity={0.7}
              accessibilityLabel={isMicActive ? 'Stop listening' : 'Start voice input'}
            >
              <AppIcon
                name={isMicActive ? 'stop' : 'mic'}
                size={20}
                color={isMicActive ? '#FFFFFF' : theme.textSecondary}
              />
            </TouchableOpacity>

            {/* Send Button */}
            <TouchableOpacity
              onPress={() => handleSend()}
              disabled={!canSend}
              style={[
                styles.sendButton,
                {
                  backgroundColor: canSend ? theme.accentPrimary : theme.surfaceElevated,
                },
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Send message"
            >
              {isGenerating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <AppIcon
                  name="send"
                  size={18}
                  color={canSend ? '#FFFFFF' : theme.textMuted}
                />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Embedded Chat History Drawer */}
      <ChatHistoryDrawer
        visible={historyDrawerVisible}
        onClose={() => setHistoryDrawerVisible(false)}
        onNewChat={() => createConversation()}
      />

      {/* 14 Integrated Skills Hub Modal */}
      <Modal
        visible={skillsHubVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSkillsHubVisible(false)}
      >
        <SkillsHubScreen
          onBack={() => setSkillsHubVisible(false)}
          onExecutePrompt={(prompt) => {
            setSkillsHubVisible(false);
            handleSend(prompt);
          }}
        />
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  kavFlex: {
    flex: 1,
    paddingBottom: 84, // Clean clearance above floating ModernBottomNav
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: DesignTokens.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyCountBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  historyCountText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerLogo: {
    width: 26,
    height: 26,
    borderRadius: 6,
  },
  headerTitle: {
    ...Typography.screenTitle,
    fontSize: 20,
  },
  listContent: {
    paddingVertical: DesignTokens.spacing.md,
  },
  toolTray: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: DesignTokens.spacing.xs,
  },
  actionCardTray: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: DesignTokens.spacing.xs,
  },
  composerContainer: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    paddingLeft: DesignTokens.spacing.lg,
    paddingRight: DesignTokens.spacing.xs,
    paddingVertical: 3,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    maxHeight: 100,
    paddingVertical: 8,
    marginRight: DesignTokens.spacing.xs,
  },
  micButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  sendButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
