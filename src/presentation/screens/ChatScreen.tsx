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
import { useModelStore } from '../../state/useModelStore';
import { AvailableModels, type ModelInfo } from '../../constants/ModelCatalog';
import { ModelDownloader } from '../../engine/ai/ModelDownloader';
import { retryConversationStorage, useConversationStore, type ChatMessageItem } from '../../state/useConversationStore';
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
import type { AgentActionPayload } from '../../types/agentControl';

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

function formatModelInfo(modelName: string, backend?: string): string {
  if (!backend) return modelName;
  return `${modelName} · ${backend}`;
}

export const ChatScreen: React.FC<{
  keyboardVisible?: boolean;
  keyboardHeight?: number;
  onKeyboardVisibilityChange?: (visible: boolean) => void;
  wakeInvocationKey?: number;
  activeTab?: 'chat' | 'voice' | 'settings';
  onTabChange?: (tab: 'chat' | 'voice' | 'settings') => void;
}> = ({
  keyboardVisible = false,
  keyboardHeight = 0,
  onKeyboardVisibilityChange,
  wakeInvocationKey = 0,
  activeTab = 'chat',
  onTabChange,
}) => {
  const theme = useTheme();

  const {
    activeMessages,
    addMessage,
    updateStreamingMessage,
    finalizeStreamingMessage,
    createConversation,
    storageError: conversationStorageError,
  } = useConversationStore();

  const [inputText, setInputText] = useState('');
  const [inputHeight, setInputHeight] = useState(38);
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
  const lastStreamingScrollRef = useRef(0);
  const lastVibrationTimeRef = useRef(0);

  const triggerResponseWritingHaptic = useCallback(() => {
    const now = Date.now();
    // Tactile phone vibration tick every 90ms while AI is typing tokens (phone physical feel, no UI jump)
    if (now - lastVibrationTimeRef.current >= 90) {
      lastVibrationTimeRef.current = now;
      try {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
          Vibration.vibrate(15);
        });
      } catch {
        Vibration.vibrate(15);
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
  const bindSpeechEngineCallbacks = useCallback(() => {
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
  }, []);

  useEffect(() => {
    setSttState('IDLE');
    if (speechEngine.getState() !== 'IDLE') {
      speechEngine.stopListening().catch(() => { });
    }

    bindSpeechEngineCallbacks();

    return () => {
      if (speechEngine.getState() !== 'IDLE') {
        speechEngine.stopListening().catch(() => { });
      }
      speechEngine.stopSpeaking().catch(() => { });
    };
  }, [bindSpeechEngineCallbacks]);

  useEffect(() => {
    if (activeTab === 'chat') {
      bindSpeechEngineCallbacks();
    }
  }, [activeTab, bindSpeechEngineCallbacks]);

  const scrollToBottom = useCallback((animated = false) => {
    if (!flatListRef.current) return;
    try {
      flatListRef.current.scrollToOffset({ offset: 999999, animated });
      flatListRef.current.getScrollResponder()?.scrollToEnd({ animated });
    } catch {
      try {
        flatListRef.current?.scrollToEnd({ animated });
      } catch {}
    }
  }, []);

  const triggerScrollToBottomSequence = useCallback((delays: number[] = [0, 50, 100, 200, 350, 500]) => {
    delays.forEach((delay) => {
      if (delay === 0) {
        requestAnimationFrame(() => scrollToBottom(false));
      } else {
        setTimeout(() => scrollToBottom(false), delay);
      }
    });
  }, [scrollToBottom]);

  // Streaming grows the list on every token. Animating each growth queues a new
  // scroll animation per token, so follow the content without animation.
  const followStreamingContent = useCallback(() => {
    flatListRef.current?.scrollToEnd({ animated: false });
  }, []);

  useEffect(() => {
    if (!keyboardVisible) return;
    triggerScrollToBottomSequence([0, 50, 120, 250, 420]);
  }, [keyboardVisible, triggerScrollToBottomSequence]);

  useEffect(() => {
    if (activeMessages.length === 0) return;
    triggerScrollToBottomSequence([0, 50, 150]);
  }, [activeMessages.length, triggerScrollToBottomSequence]);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        triggerScrollToBottomSequence([0, 50, 120, 250, 420]);
      }
    );
    return () => showSub.remove();
  }, [triggerScrollToBottomSequence]);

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

      // Preflight check: ensure active model is ready or fallback to installed model
      const modelStore = useModelStore.getState();
      let targetModelId = modelStore.activeModelId;
      const downloader = new ModelDownloader();
      let isReady = await downloader.isModelInstalled(targetModelId);

      if (!isReady) {
        for (const candidate of AvailableModels) {
          if (await downloader.isModelInstalled(candidate.id)) {
            console.log('[ChatScreen] Auto-switching to installed model candidate: ' + candidate.id);
            modelStore.setActiveModel(candidate.id);
            targetModelId = candidate.id;
            isReady = true;
            break;
          }
        }
      }

      if (!isReady) {
        finalizeStreamingMessage(
          "No AI model is installed on your device yet. Please open Settings → AI models to download a model to chat offline.",
          undefined,
          undefined,
          true,
          prompt
        );
        return;
      }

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
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 40);
        const telemetry = useInferenceTelemetryStore.getState();
        const activeModel = useModelStore.getState().activeModelId;
        const modelInfo = AvailableModels.find((m: ModelInfo) => m.id === activeModel);
        const modelName = modelInfo?.name || activeModel || 'AI Assistant';
        const inferenceBackend = telemetry.totalInferenceCount > inferenceCountBefore
          ? formatInferenceBackend(telemetry.activeBackend, telemetry.backendName)
          : undefined;
        const modelLabel = formatModelInfo(modelName, inferenceBackend);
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
          inferenceBackend,
          modelLabel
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

  const handleRetryMessage = useCallback((retryPrompt: string) => {
    void handleSend(retryPrompt);
  }, [handleSend]);

  const handleConfirmMessageAction = useCallback(async (messageId: string, action: AgentActionPayload) => {
    const succeeded = await executePendingAction(action.id);
    const result = useAgentActionStore.getState().activeAction;
    useConversationStore.getState().updateMessageActionState(
      messageId,
      succeeded ? 'SUCCESS' : 'FAILED',
      succeeded ? undefined : result?.errorMessage || 'Action execution failed.',
    );
  }, [executePendingAction]);

  const handleCancelMessageAction = useCallback((messageId: string, action: AgentActionPayload) => {
    cancelPendingAction(action.id);
    useConversationStore.getState().updateMessageActionState(messageId, 'FAILED', 'Action cancelled by user');
  }, [cancelPendingAction]);

  const renderMessage = useCallback(({ item }: { item: ChatMessageItem }) => {
    const resolvedAction = item.actionPayload
      ? activeAction?.id === item.actionPayload.id
        ? activeAction
        : actionHistory.find((action) => action.id === item.actionPayload?.id) || item.actionPayload
      : undefined;
    // Keep the message reference stable unless its action state actually changed,
    // so memoized rows do not re-render while another message is streaming.
    const message = resolvedAction && resolvedAction !== item.actionPayload
      ? { ...item, actionPayload: resolvedAction }
      : item;
    return (
      <ChatMessage
        message={message}
        onRetry={handleRetryMessage}
        onConfirmAction={handleConfirmMessageAction}
        onCancelAction={handleCancelMessageAction}
      />
    );
  }, [activeAction, actionHistory, handleRetryMessage, handleConfirmMessageAction, handleCancelMessageAction]);

  // â”€â”€â”€ Mic toggle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    if (!wakeInvocationKey) return;
    if (sttState !== 'LISTENING' && sttState !== 'RECORDING' && !isGenerating) {
      Keyboard.dismiss();
      void speechEngine.startListening(useSettingsStore.getState().config.speechRecognitionLanguage || undefined);
    }
  }, [wakeInvocationKey, sttState, isGenerating]);

  const handleToggleMic = useCallback(async () => {
    bindSpeechEngineCallbacks();
    const currentState = speechEngine.getState();
    if (sttState === 'LISTENING' || sttState === 'RECORDING' || currentState === 'LISTENING' || currentState === 'RECORDING') {
      await speechEngine.stopListening();
      setSttState('IDLE');
    } else {
      Keyboard.dismiss();
      const started = await speechEngine.startListening(useSettingsStore.getState().config.speechRecognitionLanguage || undefined);
      if (!started) {
        setSttState('IDLE');
      }
    }
  }, [sttState, bindSpeechEngineCallbacks]);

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
        {
          height: Math.max(38, Math.min(130, inputHeight)),
          color: theme.textPrimary,
          fontFamily: Typography.body.fontFamily,
        },
      ]}
      value={inputText}
      onChangeText={(text) => {
        setInputText(text);
        if (!text) setInputHeight(38);
      }}
      showSoftInputOnFocus
      placeholder={isMicActive ? 'Listening...' : 'Ask or type / for skills'}
      placeholderTextColor={theme.textMuted}
      multiline
      maxLength={1000}
      returnKeyType="send"
      onSubmitEditing={() => canSend && handleSend()}
      blurOnSubmit={false}
      onContentSizeChange={(e) => {
        const h = e.nativeEvent.contentSize.height;
        if (h) {
          setInputHeight(Math.max(38, Math.min(130, Math.ceil(h))));
        }
      }}
      onFocus={() => {
        onKeyboardVisibilityChange?.(true);
        triggerScrollToBottomSequence([0, 50, 120, 250, 420]);
      }}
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
      {isReadingDocument ? (
        <ActivityIndicator size="small" color={theme.accentPrimary} />
      ) : (
        <AppIcon name="paperclip" size={20} color={theme.textSecondary} />
      )}
    </TouchableOpacity>
  );
  const trailingActions = (
    <View style={styles.composerTrailingActions}>
      <TouchableOpacity
        onPress={handleToggleMic}
        style={styles.composerAction}
        activeOpacity={0.7}
        accessibilityLabel={isMicActive ? 'Stop listening' : 'Start voice input'}
      >
        <AppIcon
          name={isMicActive ? 'stop' : 'mic'}
          size={20}
          color={isMicActive ? theme.accentSecondary : theme.textSecondary}
        />
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => handleSend()}
        disabled={!canSend}
        style={[
          styles.sendCircleButton,
          {
            backgroundColor: canSend
              ? theme.accentPrimary
              : (theme.isDark ? '#232A3B' : '#E2E8F0'),
          },
        ]}
        activeOpacity={0.8}
        accessibilityLabel="Send message"
      >
        {isGenerating ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <AppIcon
            name="arrow-up"
            size={18}
            color={canSend ? '#FFFFFF' : (theme.isDark ? '#64748B' : '#94A3B8')}
          />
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
        style={[styles.kavFlex, { paddingBottom: 0 }]}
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
        {status !== 'IDLE' && status !== 'THINKING' && (
          <VoiceStatusBanner
            status={status}
            onCancel={() => {
              speechEngine.stopSpeaking();
              useVoiceSessionStore.getState().setStatus('IDLE');
            }}
          />
        )}

        {/* Message list */}
        <FlatList
          ref={flatListRef}
          data={activeMessages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          style={styles.flatListFlex}
          initialNumToRender={50}
          maxToRenderPerBatch={50}
          windowSize={21}
          contentContainerStyle={[
            styles.listContent,
            activeMessages.length === 0 && { flex: 1 },
            { paddingBottom: 24 },
            keyboardVisible && !windowResizesForKeyboard && Platform.OS === 'android' && {
              paddingBottom: keyboardHeight + inputHeight + 48,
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
          onContentSizeChange={() => {
            if (isGenerating) {
              const now = Date.now();
              if (now - lastStreamingScrollRef.current >= 180) {
                lastStreamingScrollRef.current = now;
                flatListRef.current?.scrollToOffset({ offset: 999999, animated: false });
              }
            }
          }}
          onLayout={() => {
            triggerScrollToBottomSequence([0, 50, 150, 300]);
          }}
          keyboardDismissMode="none"
          keyboardShouldPersistTaps="handled"
        />



        {/* Composer Bar */}
        <View
          style={[
            styles.composerContainer,
            keyboardVisible && styles.composerContainerKeyboard,
            keyboardVisible && !windowResizesForKeyboard && Platform.OS === 'android' && [
              styles.composerContainerFloating,
              { bottom: keyboardHeight + DesignTokens.spacing.sm },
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
              {
                backgroundColor: theme.surface,
                borderColor: isMicActive ? theme.accentSecondary : theme.border,
              },
            ]}
          >
            {attachmentAction}
            {messageInput}
            {trailingActions}
          </View>
        </View>
      </KeyboardAvoidingView>

      {!keyboardVisible && (
        <View style={styles.topHeaderBar}>
          <TouchableOpacity
            style={[styles.topBarIconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => setHistoryDrawerVisible(true)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Open chat sidebar"
          >
            <AppIcon name="menu" size={20} color={theme.textPrimary} />
          </TouchableOpacity>

          <View style={[styles.topBarPill, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <TouchableOpacity
              style={[
                styles.topBarPillTab,
                (!activeTab || activeTab === 'chat') && [styles.topBarPillTabActive, { backgroundColor: theme.surface }],
              ]}
              onPress={() => onTabChange?.('chat')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.topBarPillText,
                  { color: (!activeTab || activeTab === 'chat') ? theme.accentPrimary : theme.textSecondary },
                  (!activeTab || activeTab === 'chat') && { fontWeight: '700' },
                ]}
              >
                Chat
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.topBarPillTab,
                activeTab === 'voice' && [styles.topBarPillTabActive, { backgroundColor: theme.surface }],
              ]}
              onPress={() => onTabChange?.('voice')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.topBarPillText,
                  { color: activeTab === 'voice' ? theme.accentPrimary : theme.textSecondary },
                  activeTab === 'voice' && { fontWeight: '700' },
                ]}
              >
                Voice
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.topBarIconButton, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => onTabChange?.('settings')}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Settings"
          >
            <AppIcon name="settings" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
        </View>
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
  flatListFlex: {
    flex: 1,
  },
  topHeaderBar: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 8 : 12,
    left: DesignTokens.spacing.md,
    right: DesignTokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  topBarIconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  topBarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    padding: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  topBarPillTab: {
    paddingHorizontal: 20,
    paddingVertical: 7,
    borderRadius: 18,
  },
  topBarPillTabActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  topBarPillText: {
    fontSize: 13,
    fontWeight: '500',
  },
  listContent: {
    paddingTop: 68,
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
    paddingTop: DesignTokens.spacing.xs,
    paddingBottom: DesignTokens.spacing.xs,
  },
  composerContainerKeyboard: {
    paddingBottom: Platform.OS === 'android' ? 14 : 10,
  },
  composerContainerFloating: {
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
    alignItems: 'flex-end',
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    paddingHorizontal: 8,
    paddingTop: Platform.OS === 'ios' ? 8 : 6,
    paddingBottom: Platform.OS === 'ios' ? 8 : 6,
    textAlignVertical: 'center',
  },
  composerTrailingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  composerAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCircleButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  sendCircleButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerHint: { fontSize: 10, lineHeight: 14, paddingHorizontal: 8, paddingTop: 5 },
});
