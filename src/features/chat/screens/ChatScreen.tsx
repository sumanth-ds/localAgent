import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  BackHandler,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedOverlay, BlurTargetView, GlassBackdropProvider } from '../../../shared/ui';
import { type FlashListRef } from '@shopify/flash-list';
import { useConversationStore, type ChatMessageItem } from '../../../state/useConversationStore';
import { useAgentActionStore } from '../../../state/useAgentActionStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { SkillRegistry } from '../../../engine/skills/SkillRegistry';
import {
  resolveConfirmationRequirement,
  mapTargetToConfirmationCategory,
} from '../../../engine/security/ConfirmationPolicy';
import { useTheme, DesignTokens } from '../../../shared/theme';
import { AgentActionCard } from '../../../presentation/components/AgentActionCard';
import { DeviceToggleCard } from '../../../presentation/components/DeviceToggleCard';
import { ChatHistoryDrawer } from '../../../presentation/components/ChatHistoryDrawer';
import { SkillsHubScreen } from '../../../presentation/screens/skills/SkillsHubScreen';
import { AIHubScreen } from '../../hub/screens/AIHubScreen';
import { AskImageScreen } from '../../hub/screens/AskImageScreen';
import { AudioScribeScreen } from '../../hub/screens/AudioScribeScreen';
import { RoutinesScreen } from '../../hub/screens/RoutinesScreen';
import { DailyBriefingScreen } from '../../hub/screens/DailyBriefingScreen';
import { PromptLabScreen } from '../../lab/screens/PromptLabScreen';
import { Logger } from '../../../engine/diagnostics/Logger';
import { generateSecureId } from '../../../shared/utils/secureId';
import type { ToolDisplayAction } from '../../../types/tools';
import type { AgentActionPayload, ContactCandidate } from '../../../types/agentControl';
import type { SkillId } from '../../../types/skills';
import { useChatAttachments } from '../hooks/useChatAttachments';
import { useChatVoiceInput } from '../hooks/useChatVoiceInput';
import { useChatConversation } from '../hooks/useChatConversation';
import { ChatMessageList } from '../components/ChatMessageList';
import { ChatInputToolbar } from '../components/ChatInputToolbar';
import { ChatTopNavBar } from '../components/ChatTopNavBar';

export interface ChatScreenProps {
  keyboardVisible?: boolean;
  keyboardHeight?: number;
  onKeyboardVisibilityChange?: (visible: boolean) => void;
  activeTab?: 'chat' | 'voice' | 'settings';
  onTabChange?: (tab: 'chat' | 'voice' | 'settings') => void;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({
  keyboardVisible = false,
  keyboardHeight: _keyboardHeight = 0,
  activeTab = 'chat',
  onTabChange,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [inputText, setInputText] = useState('');
  const [historyDrawerVisible, setHistoryDrawerVisible] = useState(false);
  const [skillsHubVisible, setSkillsHubVisible] = useState(false);
  const [aiHubVisible, setAiHubVisible] = useState(false);
  const [promptLabVisible, setPromptLabVisible] = useState(false);
  const [askImageVisible, setAskImageVisible] = useState(false);
  const [audioScribeVisible, setAudioScribeVisible] = useState(false);
  const [routinesVisible, setRoutinesVisible] = useState(false);
  const [briefingVisible, setBriefingVisible] = useState(false);

  // Tool action handler - routes tappable actions from tool cards through centralized confirmation policy
  const handleToolAction = useCallback(async (action: ToolDisplayAction) => {
    if (!action) return;
    const { type, phoneNumber, contactName } = action;
    const skillRegistry = SkillRegistry.getInstance();
    const settingsState = useSettingsStore.getState();

    const config: Record<
      ToolDisplayAction['type'],
      { skillId: SkillId; skillAction: string; label: string; appTarget: AgentActionPayload['app'] }
    > = {
      call: { skillId: 'phone', skillAction: 'call', label: 'Call', appTarget: 'phone' },
      sms: { skillId: 'sms', skillAction: 'compose', label: 'Open SMS composer', appTarget: 'sms' },
      whatsapp: { skillId: 'whatsapp', skillAction: 'open', label: 'Open WhatsApp', appTarget: 'whatsapp' },
      open: { skillId: 'device_commands', skillAction: 'open', label: 'Open', appTarget: 'system' },
      rerun: { skillId: 'device_commands', skillAction: 'run', label: action.label || 'Run action', appTarget: 'system' },
    };

    const selected = config[type];
    const appPermission = settingsState.appPermissions[selected.appTarget] ?? 'FULL';
    if (appPermission === 'BLOCKED') {
      useConversationStore.getState().addMessage({
        sender: 'assistant',
        text: `${selected.appTarget.toUpperCase()} actions are blocked in Action Permissions settings.`,
      });
      return;
    }

    const category = mapTargetToConfirmationCategory(type === 'open' || type === 'rerun' ? action.toolName : type);
    const needsConfirmation = resolveConfirmationRequirement({
      category,
      appPermission,
      defaultRequiresConfirmation: type === 'call' || type === 'sms' || type === 'whatsapp',
    });

    const params: Record<string, unknown> =
      type === 'rerun' && action.params
        ? action.params
        : {
            contact: contactName,
            phoneNumber,
            message: action.message,
          };

    const target = contactName || phoneNumber || action.message || 'this action';
    const actionId = generateSecureId('tool-card');
    const payload: AgentActionPayload = {
      id: actionId,
      app: selected.appTarget,
      action: selected.skillAction,
      title: `${selected.label} · ${target}`,
      subtitle: phoneNumber,
      details: {
        contact: contactName,
        phone: phoneNumber,
        message: action.message,
        lastCalledAt: action.lastCalledAt,
        callStatus: action.callStatus,
        callDurationSeconds: action.callDurationSeconds,
      },
      riskLevel: type === 'call' || type === 'sms' || type === 'whatsapp' ? ('high' as const) : ('medium' as const),
      securityTier: type === 'call' || type === 'sms' || type === 'whatsapp' ? (3 as const) : (2 as const),
      state: needsConfirmation ? ('CONFIRMATION_REQUIRED' as const) : ('EXECUTING' as const),
      requiresConfirmation: needsConfirmation,
      confirmationPrompt:
        type === 'call'
          ? `Call ${target}${phoneNumber ? ` (${phoneNumber})` : ''}? Review and confirm before the call starts.`
          : type === 'sms' || type === 'whatsapp'
            ? `Open ${type === 'sms' ? 'SMS' : 'WhatsApp'} for ${target}${phoneNumber ? ` (${phoneNumber})` : ''}? Review and confirm to continue.`
            : `${selected.label}? Review and confirm to continue.`,
      createdAt: Date.now(),
    };

    const executor = async () => {
      const resolvedAction =
        type === 'rerun' && action.toolName && !['system', 'phone', 'sms', 'whatsapp'].includes(action.toolName)
          ? action.toolName
          : selected.skillAction;
      const result = await skillRegistry.executeSkill(
        selected.skillId,
        resolvedAction,
        params,
        {
          sessionId: actionId,
          timestamp: Date.now(),
          isConfirmedByUser: true,
        }
      );
      if (!result.success) {
        Logger.warn('ChatScreen', `Tool-card action ${selected.skillAction} failed`, {
          error: result.error || result.message,
        });
      }
      return { success: result.success, message: result.message };
    };

    if (needsConfirmation) {
      useAgentActionStore.getState().setPendingAction(payload, executor);
    } else {
      await useAgentActionStore.getState().executeDirectAction(payload, executor);
    }
  }, []);

  const flatListRef = useRef<FlashListRef<ChatMessageItem>>(null);
  const blurTargetRef = useRef<React.ComponentRef<typeof View>>(null);

  const activeMessages = useConversationStore((s) => s.activeMessages);
  const hydrated = useConversationStore((s) => s.hydrated);
  const storageError = useConversationStore((s) => s.storageError);
  const createConversation = useConversationStore((s) => s.createConversation);
  const addMessage = useConversationStore((s) => s.addMessage);

  const activeAction = useAgentActionStore((s) => s.pendingAction || s.activeAction);
  const actionHistory = useAgentActionStore((s) => s.actionHistory);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  const isNearBottomRef = useRef(true);

  // Scroll utilities — only auto-scroll when near bottom unless forced (e.g. user sent a message)
  const scrollToBottom = useCallback((animated = false, force = false) => {
    if (!flatListRef.current || (!force && !isNearBottomRef.current)) return;
    try {
      flatListRef.current.scrollToEnd({ animated });
    } catch (e) {
      Logger.debug('ChatScreen', 'FlashList scrollToEnd failed', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }, []);

  const triggerScrollSequence = useCallback(
    (delays: number[] = [0, 50, 150], force = false) => {
      delays.forEach((delay) => {
        if (delay === 0) {
          requestAnimationFrame(() => scrollToBottom(false, force));
        } else {
          setTimeout(() => scrollToBottom(false, force), delay);
        }
      });
    },
    [scrollToBottom]
  );

  // Chat conversation hook
  const {
    isGenerating,
    sendMessage,
    stopGeneration,
    confirmMessageAction,
    cancelMessageAction,
    selectMessageCandidate,
  } = useChatConversation(scrollToBottom);

  // Chat attachments hook
  const {
    selectedDocument,
    isReadingDocument,
    chooseImage,
    chooseFile,
    removeDraftAttachment,
    clearSelectedDocument,
  } = useChatAttachments((errorMsg) => {
    addMessage({ sender: 'assistant', text: `I couldn’t read that document. ${errorMsg}` });
  });

  // Chat voice input hook
  const { sttState, toggleMic } = useChatVoiceInput(
    activeTab === 'chat',
    (partial) => setInputText(partial),
    (finalText) => {
      if (finalText) setInputText(finalText);
    }
  );

  // Slash skills resolution
  const allSkills = useMemo(() => SkillRegistry.getInstance().getAllSkills(), []);
  const slashSkillQuery = inputText.startsWith('/')
    ? (inputText.slice(1).trim().split(/\s+/)[0]?.toLowerCase() ?? '')
    : null;
  const slashSkills = useMemo(() => {
    if (slashSkillQuery === null) return [];
    return allSkills
      .filter(
        (skill) =>
          skill.name.toLowerCase().includes(slashSkillQuery) ||
          skill.id.replace(/_/g, ' ').includes(slashSkillQuery)
      )
      .slice(0, 5);
  }, [allSkills, slashSkillQuery]);

  // Back button handling
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (promptLabVisible) {
        setPromptLabVisible(false);
        return true;
      }
      if (aiHubVisible) {
        setAiHubVisible(false);
        return true;
      }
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
  }, [
    promptLabVisible,
    aiHubVisible,
    skillsHubVisible,
    historyDrawerVisible,
    activeAction,
    cancelPendingAction,
  ]);

  // Auto-scroll when keyboard appears or messages update
  useEffect(() => {
    if (keyboardVisible) {
      triggerScrollSequence([0, 80, 220], isNearBottomRef.current);
    }
  }, [keyboardVisible, triggerScrollSequence]);

  useEffect(() => {
    if (activeMessages.length > 2) {
      triggerScrollSequence([0, 100]);
    }
  }, [activeMessages.length, triggerScrollSequence]);

  const handleSend = useCallback(
    async (textOverride?: string) => {
      const text = textOverride || inputText;
      const doc = selectedDocument;
      if (!textOverride) {
        setInputText('');
        clearSelectedDocument();
      }
      isNearBottomRef.current = true;
      if (activeMessages.length > 1) {
        triggerScrollSequence([0, 60], true);
      }
      await sendMessage(text, doc, { textOverride: Boolean(textOverride) });
    },
    [activeMessages.length, inputText, selectedDocument, clearSelectedDocument, sendMessage, triggerScrollSequence]
  );

  const headerPaddingTop = 68;

  return (
    <GlassBackdropProvider blurTarget={blurTargetRef}>
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        {/* 1. Reusable Top Navigation Bar */}
        <ChatTopNavBar
          topInset={8}
          onOpenHistory={() => setHistoryDrawerVisible(true)}
          onNewChat={() => createConversation()}
        />

        {/* 2. Message List with Keyboard Avoidance */}
        <KeyboardAvoidingView
          style={styles.flexOne}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
        >
          <BlurTargetView ref={blurTargetRef} style={styles.flexOne}>
            <ChatMessageList
              ref={flatListRef}
              messages={activeMessages}
              activeAction={activeAction}
              actionHistory={actionHistory}
              onRetry={(prompt) => void handleSend(prompt)}
              onConfirmAction={confirmMessageAction}
              onCancelAction={cancelMessageAction}
              onSelectCandidate={selectMessageCandidate}
              onToolAction={handleToolAction}
              onSelectSuggestion={(prompt) => void handleSend(prompt)}
              onNearBottomChange={(near) => {
                isNearBottomRef.current = near;
              }}
              hydrated={hydrated}
              storageError={storageError}
              isGenerating={isGenerating}
              keyboardVisible={keyboardVisible}
              headerPaddingTop={headerPaddingTop}
            />
          </BlurTargetView>

        {/* Device Toggle Card (Flashlight, etc.) synchronized with Voice */}
        <View style={styles.actionCardContainer}>
          <DeviceToggleCard />
        </View>

        {/* Active Agent Action Confirmation / Disambiguation Card (only when not already inline on a message) */}
        {activeAction &&
          !activeMessages.some((m) => m.actionPayload?.id === activeAction.id) &&
          (activeAction.state === 'CONFIRMATION_REQUIRED' ||
            activeAction.state === 'AWAITING_SELECTION' ||
            activeAction.state === 'AWAITING_PERMISSION' ||
            activeAction.state === 'WAITING_FOR_NETWORK') && (
          <View style={styles.actionCardContainer}>
            <AgentActionCard
              action={activeAction}
              onConfirm={() => confirmMessageAction(activeAction.id, activeAction)}
              onCancel={() => cancelMessageAction(activeAction.id, activeAction)}
              onRetry={() => confirmMessageAction(activeAction.id, activeAction)}
              onSelectCandidate={(candidate: ContactCandidate) =>
                void selectMessageCandidate(activeAction.id, activeAction, candidate)
              }
            />
          </View>
        )}

        {/* Chat Input Bar */}
        <ChatInputToolbar
          inputText={inputText}
          onInputTextChange={setInputText}
          onSend={() => void handleSend()}
          onStopGenerating={() => void stopGeneration()}
          isGenerating={isGenerating}
          selectedDocument={selectedDocument}
          onRemoveDocument={removeDraftAttachment}
          onChooseImage={chooseImage}
          onChooseFile={chooseFile}
          onExploreSkills={() => setSkillsHubVisible(true)}
          isReadingDocument={isReadingDocument}
          sttState={sttState}
          onToggleMic={toggleMic}
          onOpenVoice={onTabChange ? () => onTabChange('voice') : undefined}
          slashSkills={slashSkills}
          showSlashSuggestions={slashSkillQuery !== null}
          onSelectSlashSkill={(skillName) =>
            setInputText(`What can I do with the ${skillName} skill?`)
          }
          onCloseSlashSuggestions={() => setInputText('')}
          keyboardVisible={keyboardVisible}
        />
      </KeyboardAvoidingView>

      {/* 3. History Drawer */}
      <ChatHistoryDrawer
        visible={historyDrawerVisible}
        onClose={() => setHistoryDrawerVisible(false)}
        onOpenVoice={() => onTabChange?.('voice')}
        onOpenSettings={() => onTabChange?.('settings')}
        activeTab={activeTab}
      />

      {/* 4. Skills Hub Overlay */}
      <AnimatedOverlay visible={skillsHubVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <SkillsHubScreen
            onBack={() => setSkillsHubVisible(false)}
            onExecutePrompt={(prompt) => {
              setSkillsHubVisible(false);
              void handleSend(prompt);
            }}
          />
        </SafeAreaView>
      </AnimatedOverlay>

      {/* 5. AI Hub Overlay */}
      <AnimatedOverlay visible={aiHubVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <AIHubScreen
            onBack={() => setAiHubVisible(false)}
            onOpenVoice={() => {
              setAiHubVisible(false);
              onTabChange?.('voice');
            }}
            onOpenPromptLab={() => {
              setAiHubVisible(false);
              setPromptLabVisible(true);
            }}
            onOpenSkills={() => {
              setAiHubVisible(false);
              setSkillsHubVisible(true);
            }}
            onOpenSettings={() => {
              setAiHubVisible(false);
              onTabChange?.('settings');
            }}
            onOpenAskImage={() => {
              setAiHubVisible(false);
              setAskImageVisible(true);
            }}
            onOpenAudioScribe={() => {
              setAiHubVisible(false);
              setAudioScribeVisible(true);
            }}
            onOpenRoutines={() => {
              setAiHubVisible(false);
              setRoutinesVisible(true);
            }}
            onOpenBriefing={() => {
              setAiHubVisible(false);
              setBriefingVisible(true);
            }}
          />
        </SafeAreaView>
      </AnimatedOverlay>

      {/* 6. Prompt Lab Overlay */}
      <AnimatedOverlay visible={promptLabVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <PromptLabScreen onBack={() => setPromptLabVisible(false)} />
        </SafeAreaView>
      </AnimatedOverlay>

      {/* 7. Ask Image Overlay */}
      <AnimatedOverlay visible={askImageVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <AskImageScreen
            onBack={() => setAskImageVisible(false)}
            onSendToChat={(prompt) => {
              setAskImageVisible(false);
              void handleSend(prompt);
            }}
          />
        </SafeAreaView>
      </AnimatedOverlay>

      {/* 8. Audio Scribe Overlay */}
      <AnimatedOverlay visible={audioScribeVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <AudioScribeScreen
            onBack={() => setAudioScribeVisible(false)}
            onOpenLiveVoice={() => {
              setAudioScribeVisible(false);
              onTabChange?.('voice');
            }}
            onSendToChat={(prompt) => {
              setAudioScribeVisible(false);
              void handleSend(prompt);
            }}
          />
        </SafeAreaView>
      </AnimatedOverlay>

      {/* 9. Voice Routines Overlay */}
      <AnimatedOverlay visible={routinesVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <RoutinesScreen onBack={() => setRoutinesVisible(false)} />
        </SafeAreaView>
      </AnimatedOverlay>

      {/* 10. Daily Briefing Overlay */}
      <AnimatedOverlay visible={briefingVisible} variant="slide-up">
        <SafeAreaView
          style={{ flex: 1, backgroundColor: theme.background }}
          edges={['bottom', 'left', 'right']}
        >
          <DailyBriefingScreen
            onBack={() => setBriefingVisible(false)}
            onAskInChat={(prompt) => {
              setBriefingVisible(false);
              void handleSend(prompt);
            }}
          />
        </SafeAreaView>
      </AnimatedOverlay>
      </View>
    </GlassBackdropProvider>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  actionCardContainer: {
    paddingHorizontal: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.xs,
  },
});
