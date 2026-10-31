import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ActivityIndicator,
  Modal,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { AppIcon } from '../components/AppIcon';
import { ChatMessage } from '../components/ChatMessage';
import { EmptyState } from '../components/EmptyState';
import { VoiceStatusBanner } from '../components/VoiceStatusBanner';
import { ToolExecutionCard } from '../components/ToolExecutionCard';
import { ChatHistoryDrawer } from '../components/ChatHistoryDrawer';
import { AgentActionCard } from '../components/AgentActionCard';
import { SkillsHubScreen } from './skills/SkillsHubScreen';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { NativeSpeechEngine, type STTState } from '../../engine/voice/NativeSpeechEngine';
import * as DocumentPicker from 'expo-document-picker';
import { extractDocumentText, SUPPORTED_DOCUMENT_FORMATS } from '../../engine/documents/DocumentTextExtractor';

const orchestrator = new AIOrchestrator();
const speechEngine = NativeSpeechEngine.getInstance();

const PROMPT_SUGGESTIONS = [
  'What tools can you run offline on this device?',
  'Explain quantum computing in two simple sentences.',
  'Write a short polite meeting reminder.',
  'What is artificial intelligence?',
];

export const ChatScreen: React.FC<{
  keyboardVisible?: boolean;
  onKeyboardVisibilityChange?: (visible: boolean) => void;
}> = ({ keyboardVisible = false, onKeyboardVisibilityChange }) => {
  const theme = useTheme();

  const {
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
  const [selectedDocument, setSelectedDocument] = useState<{ name: string; content: string } | null>(null);
  const [isReadingDocument, setIsReadingDocument] = useState(false);

  const flatListRef = useRef<FlatList>(null);




  const status = useVoiceSessionStore((s) => s.status);
  const recentToolInvocations = useVoiceSessionStore((s) => s.recentToolInvocations);
  const activeAction = useAgentActionStore((s) => s.activeAction);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  // Handle Android hardware back button
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (skillsHubVisible) {
        setSkillsHubVisible(false);
        return true;
      }
      if (historyDrawerVisible) {
        setHistoryDrawerVisible(false);
        return true;
      }
      if (activeAction) {
        cancelPendingAction();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [skillsHubVisible, historyDrawerVisible, activeAction]);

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
        setSttState('IDLE');
        if (finalText && finalText.trim()) {
          // Keep the transcript editable so recognition mistakes are not sent as commands.
          setInputText(finalText.trim());
        }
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
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));
  }, []);

  useEffect(() => {
    if (keyboardVisible) scrollToBottom();
  }, [keyboardVisible, scrollToBottom]);

  // ─── Send handler with streaming local inference ─────────────────────────
  const handleSend = useCallback(
    async (textOverride?: string, fromVoice = false) => {
      const typedPrompt = (textOverride || inputText).trim();
      const prompt = selectedDocument
        ? `${typedPrompt || 'Summarize this document'}\n\nDocument (${selectedDocument.name}):\n${selectedDocument.content}`
        : typedPrompt;
      if (!prompt || isGenerating) return;

      // 1. Add user message
      addMessage({
        sender: 'user',
        text: selectedDocument ? `${typedPrompt || 'Summarize this document'}\n\n📄 ${selectedDocument.name}` : prompt,
      });

      if (!textOverride) {
        setInputText('');
        setSelectedDocument(null);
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

      const toolsCountBefore = useVoiceSessionStore.getState().recentToolInvocations.length;
      useAgentActionStore.getState().setActiveAction(null);

      try {
        // Only speak audio aloud when message originates from voice input
        const reply = await orchestrator.processUtterance(
          prompt,
          false,
          fromVoice,
          (token) => updateStreamingMessage(token)
        );
        const allTools = useVoiceSessionStore.getState().recentToolInvocations;
        const newTools = allTools.slice(toolsCountBefore);
        const currentAction = useAgentActionStore.getState().activeAction;

        if (reply.startsWith('Error:')) {
          finalizeStreamingMessage(
            'I couldn’t generate a reply. Check that your on-device model is ready, then try again.',
            undefined,
            undefined,
            true,
            prompt
          );
          return;
        }

        finalizeStreamingMessage(
          reply || 'Action completed offline.',
          newTools.length > 0 ? newTools : undefined,
          currentAction || undefined
        );
      } catch (err: any) {
        console.warn('[ChatScreen] Message generation failed:', err);
        finalizeStreamingMessage(
          'I couldn’t generate a reply. Check that your on-device model is ready, then try again.',
          undefined,
          undefined,
          true,
          prompt
        );
      } finally {
        setIsGenerating(false);
        scrollToBottom();
      }
    },
    [inputText, selectedDocument, isGenerating, addMessage, updateStreamingMessage, finalizeStreamingMessage, scrollToBottom],
  );

  // ─── Mic toggle ──────────────────────────────────────────────────────────
  const handleToggleMic = useCallback(async () => {
    if (sttState === 'LISTENING' || sttState === 'RECORDING') {
      await speechEngine.stopListening();
    } else {
      Keyboard.dismiss();
      await speechEngine.startListening(useSettingsStore.getState().config.speechRecognitionLanguage || undefined);
    }
  }, [sttState]);

  const handleChooseDocument = useCallback(async () => {
    if (isReadingDocument || isGenerating) return;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const file = picked.assets[0];
      setIsReadingDocument(true);
      const content = await extractDocumentText(file.uri, file.name, file.size);
      setSelectedDocument({ name: file.name, content });
    } catch (error: any) {
      const message = error?.message || 'Try another file or a text based format.';
      setSelectedDocument(null);
      // Keep feedback in the chat UI so users can recover without a blocking alert.
      addMessage({ sender: 'assistant', text: `I couldn’t read that document. ${message}` });
    } finally {
      setIsReadingDocument(false);
    }
  }, [isReadingDocument, isGenerating, addMessage]);

  const isMicActive = sttState === 'LISTENING' || sttState === 'RECORDING';
  const canSend = (!!inputText.trim() || !!selectedDocument) && !isGenerating;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={[styles.kavFlex, { paddingBottom: keyboardVisible ? 0 : 84 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        {/* Top Header with Embedded History Drawer Access */}
          <View style={[styles.headerBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => {
              Keyboard.dismiss();
              setHistoryDrawerVisible(true);
            }}
            activeOpacity={0.7}
            accessibilityLabel="Open chat history"
          >
            <AppIcon name="history" size={19} color={theme.textPrimary} />
          </TouchableOpacity>

            <View style={styles.headerCenter} accessibilityRole="header">
            <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Private AI</Text>
            <View style={styles.statusLine}><View style={[styles.statusDot, { backgroundColor: theme.accentSecondary }]} /><Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>On-device assistant</Text></View>
          </View>

          <View style={styles.headerRightActions}>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={() => {
                Keyboard.dismiss();
                setSkillsHubVisible(true);
              }}
              activeOpacity={0.7}
              accessibilityLabel="Browse skills"
            >
              <AppIcon name="apps" size={18} color={theme.accentPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.headerBtn}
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
          renderItem={({ item }) => (
            <ChatMessage
              message={item}
              onRetry={item.isError && item.retryPrompt ? () => handleSend(item.retryPrompt!) : undefined}
              onConfirmAction={async () => {
                await executePendingAction();
                useConversationStore.getState().updateMessageActionState(item.id, 'SUCCESS');
              }}
              onCancelAction={() => {
                cancelPendingAction();
                useConversationStore.getState().updateMessageActionState(item.id, 'FAILED', 'Action cancelled by user');
              }}
            />
          )}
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



        {/* Composer Bar */}
        <View
          style={[
            styles.composerContainer,
            {
              backgroundColor: theme.background,
            },
          ]}
        >
          {selectedDocument && (
            <View style={[styles.documentChip, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
              <View style={[styles.fileBadge, { backgroundColor: theme.activeTabBg }]}><AppIcon name="file-text" size={18} color={theme.accentPrimary} /></View>
              <View style={styles.documentChipText}>
                <Text style={[styles.documentName, { color: theme.textPrimary }]} numberOfLines={1}>{selectedDocument.name}</Text>
                <Text style={[styles.documentSub, { color: theme.textSecondary }]}>Attached · ready to analyze</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedDocument(null)} accessibilityLabel="Remove selected document">
                <AppIcon name="close" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
          )}
          <View
            style={[
              styles.inputWrapper,
              {
                backgroundColor: theme.inputBg,
                borderColor: isMicActive ? theme.accentSecondary : theme.inputBorder,
              },
            ]}
          >
            <TouchableOpacity
              onPress={handleChooseDocument}
              disabled={isGenerating}
              style={styles.composerAction}
              activeOpacity={0.7}
              accessibilityLabel="Attach a document"
              accessibilityHint={`Supported formats: ${SUPPORTED_DOCUMENT_FORMATS}`}
            >
              {isReadingDocument ? <ActivityIndicator size="small" color={theme.accentPrimary} /> : <AppIcon name="paperclip" size={19} color={theme.textSecondary} />}
            </TouchableOpacity>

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
              showSoftInputOnFocus
              placeholder={isMicActive ? 'Listening…' : 'Ask anything'}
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
                styles.composerAction,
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
                styles.composerAction,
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
          <Text style={[styles.composerHint, { color: theme.textMuted }]}>{selectedDocument ? 'Ask a question about your file' : 'Attach a PDF, Office or text file · processed on this device'}</Text>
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
        presentationStyle="fullScreen"
        statusBarTranslucent={true}
        onRequestClose={() => setSkillsHubVisible(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom', 'left', 'right']}>
          <SkillsHubScreen
            onBack={() => setSkillsHubVisible(false)}
            onExecutePrompt={(prompt) => {
              setSkillsHubVisible(false);
              handleSend(prompt);
            }}
          />
        </SafeAreaView>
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
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    ...Typography.screenTitle,
    fontSize: 17,
  },
  headerSubtitle: {
    ...Typography.smallMeta,
    fontSize: 11,
    marginTop: -2,
  },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  listContent: {
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.lg,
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
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: DesignTokens.spacing.xs,
  },
  documentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 9,
    marginBottom: 8,
  },
  fileBadge: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  documentChipText: { flex: 1 },
  documentName: { fontSize: 13, fontWeight: '600' },
  documentSub: { fontSize: 11, marginTop: 2 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    paddingLeft: DesignTokens.spacing.md,
    paddingRight: 5,
    paddingVertical: 5,
    minHeight: 58,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    maxHeight: 100,
    paddingVertical: 8,
    marginRight: DesignTokens.spacing.xs,
  },
  composerAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  composerHint: { fontSize: 10, lineHeight: 14, paddingHorizontal: 8, paddingTop: 5 },
});
