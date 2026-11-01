import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TextInput,
  Image,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
  Modal,
  BackHandler,
  Vibration,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { retryConversationStorage, useConversationStore } from '../../state/useConversationStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useInferenceTelemetryStore } from '../../state/useInferenceTelemetryStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { SkillRegistry } from '../../engine/skills/SkillRegistry';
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
import { persistPickedAttachment, removePersistedAttachment } from '../../engine/documents/ChatAttachmentStorage';
import { formatAttachmentSize } from '../../engine/documents/AttachmentMetadata';
import type { HardwareAccelerationType } from '../../engine/ai/HardwareAccelerationDetector';
import type { ChatAttachment } from '../../types/attachments';

const orchestrator = new AIOrchestrator();
const speechEngine = NativeSpeechEngine.getInstance();

const PROMPT_SUGGESTIONS = [
  'What tools can you run offline on this device?',
  'Explain quantum computing in two simple sentences.',
  'Write a short polite meeting reminder.',
  'What is artificial intelligence?',
];

function formatInferenceBackend(backend: HardwareAccelerationType, backendName: string): string {
  const deviceName = backendName.match(/\(([^)]+)\)/)?.[1];
  return deviceName ? `${backend} · ${deviceName}` : backend;
}

export const ChatScreen: React.FC<{
  keyboardVisible?: boolean;
  keyboardHeight?: number;
  onKeyboardVisibilityChange?: (visible: boolean) => void;
  wakeInvocationKey?: number;
}> = ({ keyboardVisible = false, keyboardHeight = 0, onKeyboardVisibilityChange, wakeInvocationKey = 0 }) => {
  const theme = useTheme();
  const { width: viewportWidth } = useWindowDimensions();
  const expandedComposerHeight = Math.min(196, Math.max(120, Math.round(viewportWidth * 0.28)));
  const expandedInputHeight = expandedComposerHeight - 60;

  const {
    activeMessages,
    addMessage,
    updateStreamingMessage,
    finalizeStreamingMessage,
    createConversation,
    storageError: conversationStorageError,
  } = useConversationStore();

  const [inputText, setInputText] = useState('');
  const [sttState, setSttState] = useState<STTState>('IDLE');
  const [isGenerating, setIsGenerating] = useState(false);
  const [historyDrawerVisible, setHistoryDrawerVisible] = useState(false);
  const [skillsHubVisible, setSkillsHubVisible] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<{ attachment: ChatAttachment; content: string; processingError?: string } | null>(null);
  const [isReadingDocument, setIsReadingDocument] = useState(false);
  const allSkills = useMemo(() => SkillRegistry.getInstance().getAllSkills(), []);
  const slashSkillQuery = inputText.startsWith('/')
    ? inputText.slice(1).trim().split(/\s+/)[0]?.toLowerCase() ?? ''
    : null;
  const slashSkills = slashSkillQuery === null
    ? []
    : allSkills
      .filter((skill) => (
        skill.name.toLowerCase().includes(slashSkillQuery)
        || skill.id.replace(/_/g, ' ').includes(slashSkillQuery)
      ))
      .slice(0, 5);

  const flatListRef = useRef<FlatList>(null);
  const rootHeightBeforeKeyboardRef = useRef(0);
  const [windowResizesForKeyboard, setWindowResizesForKeyboard] = useState(false);
  const lastVibrationTimeRef = useRef(0);

  const triggerResponseWritingHaptic = useCallback(() => {
    const now = Date.now();
    // Throttle vibration to provide a crisp, tactile typing rhythm as response tokens are written
    if (now - lastVibrationTimeRef.current >= 80) {
      lastVibrationTimeRef.current = now;
      try {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {
          Vibration.vibrate(20);
        });
      } catch {
        Vibration.vibrate(20);
      }
    }
  }, []);




  const status = useVoiceSessionStore((s) => s.status);
  const recentToolInvocations = useVoiceSessionStore((s) => s.recentToolInvocations);
  const activeAction = useAgentActionStore((s) => s.activeAction);
  const actionHistory = useAgentActionStore((s) => s.actionHistory);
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

  // â”€â”€â”€ STT Callbacks â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    setSttState('IDLE');
    if (speechEngine.getState() !== 'IDLE') {
      speechEngine.stopListening().catch(() => { });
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
        speechEngine.stopListening().catch(() => { });
      }
      speechEngine.stopSpeaking().catch(() => { });
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));
  }, []);

  useEffect(() => {
    if (keyboardVisible) scrollToBottom();
  }, [keyboardVisible, scrollToBottom]);

  // â”€â”€â”€ Send handler with streaming local inference â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSend = useCallback(
    async (textOverride?: string, fromVoice = false) => {
      const typedPrompt = (textOverride || inputText).trim();
      const attachment = selectedDocument?.attachment;
      const attachmentContext = selectedDocument
        ? selectedDocument.content
          ? `\n\nExtracted text from ${attachment?.originalName}:\n${selectedDocument.content}`
          : `\n\nThe file "${attachment?.originalName}" is attached. ${selectedDocument.processingError || 'Its contents could not be extracted on this device; do not claim to have analyzed the file.'}`
        : '';
      const prompt = selectedDocument
        ? `${typedPrompt || 'Analyze the attached file'}${attachmentContext}`
        : typedPrompt;
      if (!prompt || isGenerating) return;

      // 1. Add user message
      addMessage({
        sender: 'user',
        text: typedPrompt || (attachment ? `Attached ${attachment.originalName}` : prompt),
        attachments: attachment ? [{ ...attachment, status: 'attached' }] : undefined,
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
      const inferenceCountBefore = useInferenceTelemetryStore.getState().totalInferenceCount;
      useAgentActionStore.getState().setActiveAction(null);

      try {
        // Only speak audio aloud when message originates from voice input
        const reply = await orchestrator.processUtterance(
          prompt,
          false,
          fromVoice,
          (token) => {
            updateStreamingMessage(token);
            triggerResponseWritingHaptic();
          }
        );
        const telemetry = useInferenceTelemetryStore.getState();
        const inferenceBackend = telemetry.totalInferenceCount > inferenceCountBefore
          ? formatInferenceBackend(telemetry.activeBackend, telemetry.backendName)
          : undefined;
        const allTools = useVoiceSessionStore.getState().recentToolInvocations;
        const newTools = allTools.slice(toolsCountBefore);
        const currentAction = useAgentActionStore.getState().activeAction;

        if (reply.startsWith('Error:')) {
          const errorMessage = reply.slice('Error:'.length).trim();
          finalizeStreamingMessage(
            errorMessage
              ? `I couldn't generate a reply: ${errorMessage}`
              : "I couldn't generate a reply. Check Model status in Settings and try again.",
            undefined,
            undefined,
            true,
            prompt,
            inferenceBackend
          );
          return;
        }

        finalizeStreamingMessage(
          reply || 'Action completed offline.',
          newTools.length > 0 ? newTools : undefined,
          currentAction || undefined,
          false,
          undefined,
          inferenceBackend
        );
      } catch (err: any) {
        console.warn('[ChatScreen] Message generation failed:', err);
        const errorMessage = err instanceof Error ? err.message : 'Unknown inference error.';
        finalizeStreamingMessage(
          `I couldn't generate a reply: ${errorMessage}`,
          undefined,
          undefined,
          true,
          prompt,
          useInferenceTelemetryStore.getState().totalInferenceCount > inferenceCountBefore
            ? formatInferenceBackend(
              useInferenceTelemetryStore.getState().activeBackend,
              useInferenceTelemetryStore.getState().backendName
            )
            : undefined
        );
      } finally {
        setIsGenerating(false);
        scrollToBottom();
      }
    },
    [inputText, selectedDocument, isGenerating, addMessage, updateStreamingMessage, finalizeStreamingMessage, scrollToBottom],
  );

  // â”€â”€â”€ Mic toggle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    if (!wakeInvocationKey) return;
    if (sttState !== 'LISTENING' && sttState !== 'RECORDING' && !isGenerating) {
      Keyboard.dismiss();
      void speechEngine.startListening(useSettingsStore.getState().config.speechRecognitionLanguage || undefined);
    }
  }, [wakeInvocationKey, sttState, isGenerating]);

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
    const previousAttachment = selectedDocument?.attachment;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['*/*', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const file = picked.assets[0];
      setIsReadingDocument(true);
      const attachment = await persistPickedAttachment(file);
      if (previousAttachment && previousAttachment.id !== attachment.id) {
        void removePersistedAttachment(previousAttachment).catch((error: unknown) => {
          console.warn('[ChatScreen] Could not replace the previous draft attachment:', error);
        });
      }
      setSelectedDocument({ attachment: { ...attachment, status: 'processing' }, content: '' });
      let content = '';
      let processingError: string | undefined;
      if (['image', 'pdf', 'document', 'spreadsheet', 'text'].includes(attachment.type)) {
        try {
          content = await extractDocumentText(attachment.localUri, attachment.originalName, attachment.size);
        } catch (error) {
          processingError = error instanceof Error ? error.message : 'Local text extraction failed.';
        }
      } else {
        processingError = 'This file type can be attached, but this model cannot analyze its contents.';
      }
      setSelectedDocument({
        attachment: { ...attachment, status: 'ready' },
        content,
        processingError,
      });
    } catch (error: any) {
      const message = error?.message || 'Try another file or a text based format.';
      // Keep feedback in the chat UI so users can recover without a blocking alert.
      addMessage({ sender: 'assistant', text: `I couldnâ€™t read that document. ${message}` });
    } finally {
      setIsReadingDocument(false);
    }
  }, [isReadingDocument, isGenerating, selectedDocument, addMessage]);

  const isMicActive = sttState === 'LISTENING' || sttState === 'RECORDING';
  const canSend = slashSkillQuery === null && (!!inputText.trim() || !!selectedDocument) && !isGenerating && !isReadingDocument;
  const messageInput = (
    <TextInput
      style={[
        styles.input,
        keyboardVisible ? styles.inputExpanded : styles.inputCollapsed,
        keyboardVisible && { height: expandedInputHeight },
        {
          color: theme.textPrimary,
          fontFamily: Typography.body.fontFamily,
        },
      ]}
      value={inputText}
      onChangeText={setInputText}
      showSoftInputOnFocus
      placeholder={isMicActive ? 'Listeningâ€¦' : 'Ask or type / for skills'}
      placeholderTextColor={theme.textMuted}
      multiline
      maxLength={1000}
      returnKeyType="send"
      onSubmitEditing={() => canSend && handleSend()}
      blurOnSubmit={false}
      onFocus={() => onKeyboardVisibilityChange?.(true)}
      accessibilityLabel="Message input"
    />
  );
  const attachmentAction = (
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
  );
  const trailingActions = (
    <View style={styles.composerTrailingActions}>
      <TouchableOpacity
        onPress={handleToggleMic}
        style={[
          styles.composerAction,
          isMicActive && { backgroundColor: theme.accentSecondary },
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

      <TouchableOpacity
        onPress={() => handleSend()}
        disabled={!canSend}
        style={[
          styles.composerAction,
          { backgroundColor: canSend ? theme.accentPrimary : theme.surfaceElevated },
        ]}
        activeOpacity={0.8}
        accessibilityLabel="Send message"
      >
        {isGenerating ? (
          <ActivityIndicator size="small" color={theme.primaryActionText} />
        ) : (
          <AppIcon name="send" size={18} color={canSend ? theme.primaryActionText : theme.textMuted} />
        )}
      </TouchableOpacity>
    </View>
  );

  return (
    <View
      style={[styles.root, { backgroundColor: theme.background }]}
      onLayout={(event) => {
        const height = event.nativeEvent.layout.height;
        if (!keyboardVisible) {
          rootHeightBeforeKeyboardRef.current = height;
          setWindowResizesForKeyboard(false);
          return;
        }
        if (rootHeightBeforeKeyboardRef.current > 0) {
          setWindowResizesForKeyboard(rootHeightBeforeKeyboardRef.current - height > 80);
        }
      }}
    >
      <KeyboardAvoidingView
        style={[styles.kavFlex, { paddingBottom: keyboardVisible ? 0 : 84 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        {conversationStorageError && (
          <View style={{
            marginHorizontal: 16,
            marginTop: 8,
            padding: 10,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: theme.accentWarning,
            backgroundColor: theme.surface,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}>
            <Text style={{ color: theme.textSecondary, flex: 1, fontSize: 12 }}>
              History storage issue: {conversationStorageError}
            </Text>
            <TouchableOpacity onPress={() => {
              void retryConversationStorage().catch((error: unknown) => {
                console.warn('[ChatScreen] Conversation storage retry failed:', error);
              });
            }}>
              <Text style={{ color: theme.accentPrimary, fontWeight: '700', fontSize: 12 }}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}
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
          renderItem={({ item }) => {
            const messageAction = item.actionPayload
              ? activeAction?.id === item.actionPayload.id
                ? activeAction
                : actionHistory.find((action) => action.id === item.actionPayload?.id) || item.actionPayload
              : undefined;
            return (
              <ChatMessage
                message={messageAction ? { ...item, actionPayload: messageAction } : item}
                onRetry={item.isError && item.retryPrompt ? () => handleSend(item.retryPrompt!) : undefined}
                onConfirmAction={async (action) => {
                  const succeeded = await executePendingAction(action.id);
                  const result = useAgentActionStore.getState().activeAction;
                  useConversationStore.getState().updateMessageActionState(
                    item.id,
                    succeeded ? 'SUCCESS' : 'FAILED',
                    succeeded ? undefined : result?.errorMessage || 'Action execution failed.',
                  );
                }}
                onCancelAction={(action) => {
                  cancelPendingAction(action.id);
                  useConversationStore.getState().updateMessageActionState(item.id, 'FAILED', 'Action cancelled by user');
                }}
              />
            );
          }}
          contentContainerStyle={[
            styles.listContent,
            activeMessages.length === 0 && { flex: 1 },
            keyboardVisible && !windowResizesForKeyboard && Platform.OS === 'android' && {
              paddingBottom: keyboardHeight + expandedComposerHeight + DesignTokens.spacing.xl + DesignTokens.spacing.md,
            },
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
            keyboardVisible && !windowResizesForKeyboard && Platform.OS === 'android' && [
              styles.composerContainerKeyboard,
              { bottom: keyboardHeight + DesignTokens.spacing.md },
            ],
            {
              backgroundColor: theme.background,
            },
          ]}
        >
          {slashSkillQuery !== null && (
            <View style={[styles.slashSkillsPanel, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <View style={styles.slashSkillsHeader}>
                <View>
                  <Text style={[styles.slashSkillsTitle, { color: theme.textPrimary }]}>Discover skills</Text>
                  <Text style={[styles.slashSkillsHint, { color: theme.textSecondary }]}>
                    Choose one to ask what it can do
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setInputText('');
                    Keyboard.dismiss();
                    setSkillsHubVisible(true);
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Browse all AI skills"
                >
                  <Text style={[styles.browseSkillsText, { color: theme.accentPrimary }]}>Browse all</Text>
                </TouchableOpacity>
              </View>
              <ScrollView
                style={styles.slashSkillsList}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
              >
                {slashSkills.length > 0 ? slashSkills.map((skill) => (
                  <TouchableOpacity
                    key={skill.id}
                    style={[styles.slashSkillRow, { borderTopColor: theme.border }]}
                    onPress={() => setInputText(`What can I do with the ${skill.name} skill?`)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`Ask what the ${skill.name} skill can do`}
                  >
                    <AppIcon name="sparkles" size={16} color={theme.accentPrimary} />
                    <View style={styles.slashSkillText}>
                      <Text style={[styles.slashSkillName, { color: theme.textPrimary }]}>{skill.name}</Text>
                      <Text style={[styles.slashSkillDescription, { color: theme.textSecondary }]} numberOfLines={1}>
                        {skill.description}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )) : (
                  <Text style={[styles.noSlashSkills, { color: theme.textSecondary }]}>
                    No matching skills. Try another name.
                  </Text>
                )}
              </ScrollView>
            </View>
          )}
          {selectedDocument && (
            <View style={[styles.documentChip, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
              {selectedDocument.attachment.type === 'image' ? (
                <Image source={{ uri: selectedDocument.attachment.localUri }} style={styles.attachmentThumbnail} resizeMode="cover" />
              ) : (
                <View style={[styles.fileBadge, { backgroundColor: theme.activeTabBg }]}><AppIcon name="file-text" size={18} color={theme.accentPrimary} /></View>
              )}
              <View style={styles.documentChipText}>
                <Text style={[styles.documentName, { color: theme.textPrimary }]} numberOfLines={1}>{selectedDocument.attachment.originalName}</Text>
                <Text style={[styles.documentSub, { color: theme.textSecondary }]}>
                  {selectedDocument.attachment.status === 'processing' ? 'Processing locally…' :
                    selectedDocument.processingError ? 'Attached · contents unavailable' :
                      `${formatAttachmentSize(selectedDocument.attachment.size)} · ready`}
                </Text>
              </View>
              <TouchableOpacity onPress={() => {
                const current = selectedDocument;
                setSelectedDocument(null);
                void removePersistedAttachment(current.attachment).catch((error: unknown) => {
                  console.warn('[ChatScreen] Could not remove draft attachment:', error);
                });
              }} accessibilityLabel="Remove selected document">
                <AppIcon name="close" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
          )}
          <View
            style={[
              styles.inputWrapper,
              keyboardVisible && [styles.inputWrapperExpanded, { height: expandedComposerHeight }],
              {
                backgroundColor: theme.inputBg,
                borderColor: isMicActive ? theme.accentSecondary : theme.inputBorder,
              },
            ]}
          >
            {messageInput}
            <View
              style={[
                styles.composerActions,
                keyboardVisible ? styles.composerActionsExpanded : styles.composerActionsCompact,
              ]}
            >
              {attachmentAction}
              {trailingActions}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {!keyboardVisible && (
        <TouchableOpacity
          style={[styles.sidebarButton, { backgroundColor: theme.surfaceElevated }]}
          onPress={() => setHistoryDrawerVisible(true)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open chat sidebar"
        >
          <AppIcon name="menu" size={20} color={theme.textPrimary} />
        </TouchableOpacity>
      )}

      {/* Embedded Chat History Drawer */}
      <ChatHistoryDrawer
        visible={historyDrawerVisible}
        onClose={() => setHistoryDrawerVisible(false)}
        onNewChat={() => createConversation()}
        onBrowseSkills={() => setSkillsHubVisible(true)}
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
  sidebarButton: {
    position: 'absolute',
    top: 8,
    left: DesignTokens.spacing.md,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  listContent: {
    paddingTop: 56,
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
  composerContainerKeyboard: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  slashSkillsPanel: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.lg,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    marginBottom: DesignTokens.spacing.sm,
    maxHeight: 220,
  },
  slashSkillsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: DesignTokens.spacing.xs,
  },
  slashSkillsTitle: {
    ...Typography.bodyMedium,
    fontSize: 14,
    fontWeight: '600',
  },
  slashSkillsHint: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  browseSkillsText: {
    ...Typography.smallMeta,
    fontWeight: '600',
  },
  slashSkillsList: {
    flexShrink: 1,
  },
  slashSkillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: DesignTokens.spacing.xs,
  },
  slashSkillText: {
    flex: 1,
  },
  slashSkillName: {
    ...Typography.bodyMedium,
    fontSize: 13,
  },
  slashSkillDescription: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  noSlashSkills: {
    ...Typography.smallMeta,
    paddingVertical: DesignTokens.spacing.md,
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
  attachmentThumbnail: { width: 56, height: 48, borderRadius: 10, backgroundColor: '#17191F' },
  documentChipText: { flex: 1 },
  documentName: { fontSize: 13, fontWeight: '600' },
  documentSub: { fontSize: 11, marginTop: 2 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    borderRadius: 22,
    borderWidth: 1,
    padding: 0,
    minHeight: 58,
  },
  inputWrapperExpanded: {
    flexDirection: 'column',
    alignItems: 'stretch',
    minHeight: 0,
    borderRadius: 26,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: 4,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    maxHeight: 100,
    paddingVertical: 8,
    marginRight: DesignTokens.spacing.xs,
  },
  inputExpanded: {
    width: '100%',
    minHeight: 48,
    flex: 1,
    marginRight: 0,
    paddingHorizontal: DesignTokens.spacing.xs,
    paddingTop: DesignTokens.spacing.xs,
    textAlignVertical: 'top',
  },
  inputCollapsed: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 58,
    right: 104,
    maxHeight: 48,
    marginRight: 0,
    paddingVertical: 4,
    textAlignVertical: 'center',
  },
  composerActions: {
    alignItems: 'center',
  },
  composerActionsCompact: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 4,
    right: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  composerActionsExpanded: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  composerTrailingActions: {
    flexDirection: 'row',
    alignItems: 'center',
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
