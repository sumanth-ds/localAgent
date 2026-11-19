import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Modal,
  BackHandler,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConversationStore } from '../../../state/useConversationStore';
import { useAgentActionStore } from '../../../state/useAgentActionStore';
import { SkillRegistry } from '../../../engine/skills/SkillRegistry';
import { useTheme, DesignTokens } from '../../../shared/theme';
import { AgentActionCard } from '../../../presentation/components/AgentActionCard';
import { ChatHistoryDrawer } from '../../../presentation/components/ChatHistoryDrawer';
import { SkillsHubScreen } from '../../../presentation/screens/skills/SkillsHubScreen';
import { Logger } from '../../../engine/diagnostics/Logger';
import type { ToolDisplayAction } from '../../../types/tools';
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

  // Tool action handler - routes tappable actions from tool cards
  const handleToolAction = useCallback((action: ToolDisplayAction) => {
    if (!action) return;
    const { type, phoneNumber, contactName } = action;
    const skillRegistry = SkillRegistry.getInstance();
    const runAction = (skillId: SkillId, skillAction: string, params: Record<string, unknown>) => {
      void skillRegistry.executeSkill(skillId, skillAction, params).catch((error: unknown) => {
        Logger.warn('ChatScreen', `Tool card action ${skillAction} failed for ${skillId}`, {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    };

    switch (type) {
      case 'call':
        // Initialize a phone call
        runAction('phone', 'call', {
          contact: contactName || phoneNumber,
          phoneNumber,
          requireConfirmation: false,
        });
        break;
      case 'sms':
        // Open SMS composer (never send directly)
        runAction('sms', 'compose', {
          contact: contactName,
          phoneNumber,
          requireConfirmation: false,
        });
        break;
      case 'whatsapp':
        // Open WhatsApp composer/chat (never send directly)
        runAction('whatsapp', 'open', {
          contact: contactName,
          phoneNumber,
          requireConfirmation: false,
        });
        break;
      default:
        Logger.debug('ChatScreen', `Unhandled tool action type: ${String(type)}`);
    }
  }, []);

  const flatListRef = useRef<FlatList>(null);

  const activeMessages = useConversationStore((s) => s.activeMessages);
  const createConversation = useConversationStore((s) => s.createConversation);
  const addMessage = useConversationStore((s) => s.addMessage);

  const activeAction = useAgentActionStore((s) => s.pendingAction || s.activeAction);
  const actionHistory = useAgentActionStore((s) => s.actionHistory);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  // Scroll utilities
  const scrollToBottom = useCallback((animated = false) => {
    if (!flatListRef.current) return;
    try {
      flatListRef.current.scrollToOffset({ offset: 999999, animated });
      flatListRef.current.getScrollResponder()?.scrollToEnd({ animated });
    } catch {
      try {
        flatListRef.current?.scrollToEnd({ animated });
      } catch (e) {
        Logger.debug('ChatScreen', 'FlatList scrollToEnd failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }, []);

  const triggerScrollSequence = useCallback((delays: number[] = [0, 50, 150]) => {
    delays.forEach((delay) => {
      if (delay === 0) {
        requestAnimationFrame(() => scrollToBottom(false));
      } else {
        setTimeout(() => scrollToBottom(false), delay);
      }
    });
  }, [scrollToBottom]);

  // Chat conversation hook
  const { isGenerating, sendMessage, confirmMessageAction, cancelMessageAction } =
    useChatConversation(scrollToBottom);

  // Chat attachments hook
  const {
    selectedDocument,
    isReadingDocument,
    chooseDocument,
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
    ? inputText.slice(1).trim().split(/\s+/)[0]?.toLowerCase() ?? ''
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
  }, [skillsHubVisible, historyDrawerVisible, activeAction, cancelPendingAction]);

  // Auto-scroll when keyboard appears or messages update
  useEffect(() => {
    if (keyboardVisible) {
      requestAnimationFrame(() => {
        scrollToBottom(true);
      });
    }
  }, [keyboardVisible, scrollToBottom]);

  useEffect(() => {
    if (activeMessages.length > 0) {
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
      await sendMessage(text, doc, { textOverride: Boolean(textOverride) });
    },
    [inputText, selectedDocument, clearSelectedDocument, sendMessage]
  );

  const headerPaddingTop = 64;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* 1. Reusable Top Navigation Bar */}
      <ChatTopNavBar
        topInset={12}
        onOpenHistory={() => setHistoryDrawerVisible(true)}
        onSwitchToVoice={() => onTabChange?.('voice')}
        onOpenSettings={() => onTabChange?.('settings')}
      />

      {/* 2. Message List with Keyboard Avoidance */}
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      >
        <ChatMessageList
          ref={flatListRef}
          messages={activeMessages}
          activeAction={activeAction}
          actionHistory={actionHistory}
          onRetry={(prompt) => void handleSend(prompt)}
          onConfirmAction={confirmMessageAction}
          onCancelAction={cancelMessageAction}
          onSelectSuggestion={(prompt) => void handleSend(prompt)}
          onToolAction={handleToolAction}
          headerPaddingTop={headerPaddingTop}
        />

        {/* Active Agent Action Confirmation Card */}
        {activeAction && activeAction.state === 'CONFIRMATION_REQUIRED' && (
          <View style={styles.actionCardContainer}>
            <AgentActionCard
              action={activeAction}
              onConfirm={() => confirmMessageAction(activeAction.id, activeAction)}
              onCancel={() => cancelMessageAction(activeAction.id, activeAction)}
            />
          </View>
        )}

        {/* Chat Input Bar */}
        <ChatInputToolbar
          inputText={inputText}
          onInputTextChange={setInputText}
          onSend={() => void handleSend()}
          isGenerating={isGenerating}
          selectedDocument={selectedDocument}
          onRemoveDocument={removeDraftAttachment}
          onChooseDocument={chooseDocument}
          isReadingDocument={isReadingDocument}
          sttState={sttState}
          onToggleMic={toggleMic}
          slashSkills={slashSkills}
          showSlashSuggestions={slashSkillQuery !== null}
          onSelectSlashSkill={(skillName) => setInputText(`What can I do with the ${skillName} skill?`)}
          onCloseSlashSuggestions={() => setInputText('')}
          keyboardVisible={keyboardVisible}
        />
      </KeyboardAvoidingView>

      {/* 3. History Drawer */}
      <ChatHistoryDrawer
        visible={historyDrawerVisible}
        onClose={() => setHistoryDrawerVisible(false)}
        onNewChat={() => createConversation()}
        onBrowseSkills={() => setSkillsHubVisible(true)}
      />

      {/* 4. Skills Hub Modal */}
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
              void handleSend(prompt);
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
  flexOne: {
    flex: 1,
  },
  actionCardContainer: {
    paddingHorizontal: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.xs,
  },
});
