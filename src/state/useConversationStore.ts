import { create } from 'zustand';
import type { ToolInvocationRecord } from '../types/tools';
import type { AgentActionPayload } from '../types/agentControl';

export interface ChatMessageItem {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isStreaming?: boolean;
  isError?: boolean;
  retryPrompt?: string;
  toolInvocations?: ToolInvocationRecord[];
  actionPayload?: AgentActionPayload;
}

export interface Conversation {
  id: string;
  title: string;
  lastMessageSnippet: string;
  updatedAt: number;
  messages: ChatMessageItem[];
}

interface ConversationStore {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeMessages: ChatMessageItem[];

  createConversation: (initialTitle?: string) => string;
  setActiveConversation: (id: string) => void;
  addMessage: (message: Omit<ChatMessageItem, 'id' | 'timestamp'>) => void;
  updateStreamingMessage: (token: string) => void;
  finalizeStreamingMessage: (
    finalText?: string,
    toolInvocations?: ToolInvocationRecord[],
    actionPayload?: AgentActionPayload,
    isError?: boolean,
    retryPrompt?: string
  ) => void;
  updateMessageActionState: (
    messageId: string,
    state: AgentActionPayload['state'],
    errorMessage?: string
  ) => void;
  deleteConversation: (id: string) => void;
  clearAllConversations: () => void;
}

const DEFAULT_CONVERSATION_ID = 'conv_default';

const initialConversations: Conversation[] = [
  {
    id: DEFAULT_CONVERSATION_ID,
    title: 'Private AI Assistant',
    lastMessageSnippet: 'Hello! I am your private AI assistant. Everything stays strictly on your device.',
    updatedAt: Date.now(),
    messages: [
      {
        id: 'msg_welcome',
        sender: 'assistant',
        text: 'Hello! I am your private on-device assistant. All language processing and voice transcription run locally on this phone without sending data to the cloud. How can I help you today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ],
  },
];

export const useConversationStore = create<ConversationStore>((set, get) => ({
  conversations: initialConversations,
  activeConversationId: DEFAULT_CONVERSATION_ID,
  activeMessages: initialConversations[0].messages,

  createConversation: (initialTitle = 'New Conversation') => {
    const id = `conv_${Date.now()}`;
    const newConv: Conversation = {
      id,
      title: initialTitle,
      lastMessageSnippet: 'Started new private chat',
      updatedAt: Date.now(),
      messages: [],
    };

    set((state) => ({
      conversations: [newConv, ...state.conversations],
      activeConversationId: id,
      activeMessages: [],
    }));
    return id;
  },

  setActiveConversation: (id: string) => {
    const conv = get().conversations.find((c) => c.id === id);
    if (conv) {
      set({
        activeConversationId: id,
        activeMessages: conv.messages,
      });
    }
  },

  addMessage: (msg) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const fullMsg: ChatMessageItem = {
      ...msg,
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: timeStr,
    };

    const { activeConversationId, conversations, activeMessages } = get();
    const updatedMessages = [...activeMessages, fullMsg];

    let targetConvId = activeConversationId;
    let updatedConversations = [...conversations];

    if (!targetConvId || !conversations.some((c) => c.id === targetConvId)) {
      targetConvId = `conv_${Date.now()}`;
      const newConv: Conversation = {
        id: targetConvId,
        title: msg.text.slice(0, 32) || 'New Conversation',
        lastMessageSnippet: msg.text.slice(0, 60),
        updatedAt: Date.now(),
        messages: updatedMessages,
      };
      updatedConversations = [newConv, ...conversations];
    } else {
      updatedConversations = conversations.map((c) => {
        if (c.id === targetConvId) {
          const autoTitle = c.messages.length === 0 ? msg.text.slice(0, 32) : c.title;
          return {
            ...c,
            title: autoTitle,
            lastMessageSnippet: msg.text.trim() ? msg.text.slice(0, 60) : c.lastMessageSnippet,
            updatedAt: Date.now(),
            messages: updatedMessages,
          };
        }
        return c;
      });
    }

    set({
      activeConversationId: targetConvId,
      activeMessages: updatedMessages,
      conversations: updatedConversations,
    });
  },

  updateStreamingMessage: (token: string) => {
    const { activeMessages, activeConversationId, conversations } = get();
    if (activeMessages.length === 0) return;

    const lastIdx = activeMessages.length - 1;
    const lastMsg = activeMessages[lastIdx];

    if (lastMsg.sender === 'assistant' && lastMsg.isStreaming) {
      const updated = {
        ...lastMsg,
        text: lastMsg.text + token,
      };
      const updatedMessages = [...activeMessages.slice(0, lastIdx), updated];
      set({
        activeMessages: updatedMessages,
        conversations: conversations.map((conversation) =>
          conversation.id === activeConversationId
            ? {
                ...conversation,
                lastMessageSnippet: updated.text.slice(0, 60),
                updatedAt: Date.now(),
                messages: updatedMessages,
              }
            : conversation
        ),
      });
    }
  },

  finalizeStreamingMessage: (
    finalText?: string,
    toolInvocations?: ToolInvocationRecord[],
    actionPayload?: AgentActionPayload,
    isError?: boolean,
    retryPrompt?: string
  ) => {
    const { activeConversationId, conversations, activeMessages } = get();
    if (activeMessages.length === 0) return;

    const lastIdx = activeMessages.length - 1;
    const lastMsg = activeMessages[lastIdx];

    if (lastMsg.sender === 'assistant') {
      const updated: ChatMessageItem = {
        ...lastMsg,
        text: finalText !== undefined ? finalText : lastMsg.text,
        isStreaming: false,
        isError: isError || false,
        retryPrompt,
        toolInvocations: toolInvocations || lastMsg.toolInvocations,
        actionPayload: actionPayload || lastMsg.actionPayload,
      };
      const updatedMessages = [...activeMessages.slice(0, lastIdx), updated];

      const updatedConversations = conversations.map((c) => {
        if (c.id === activeConversationId) {
          return {
            ...c,
            lastMessageSnippet: updated.text.slice(0, 60),
            updatedAt: Date.now(),
            messages: updatedMessages,
          };
        }
        return c;
      });

      set({
        activeMessages: updatedMessages,
        conversations: updatedConversations,
      });
    }
  },

  updateMessageActionState: (messageId, state, errorMessage) => {
    const { activeConversationId, conversations, activeMessages } = get();
    const updatedMessages = activeMessages.map((m) => {
      if (m.id === messageId && m.actionPayload) {
        return {
          ...m,
          actionPayload: {
            ...m.actionPayload,
            state,
            errorMessage,
          },
        };
      }
      return m;
    });

    const updatedConversations = conversations.map((c) => {
      if (c.id === activeConversationId) {
        return {
          ...c,
          messages: updatedMessages,
        };
      }
      return c;
    });

    set({
      activeMessages: updatedMessages,
      conversations: updatedConversations,
    });
  },

  deleteConversation: (id: string) => {
    const { conversations, activeConversationId } = get();
    const remaining = conversations.filter((c) => c.id !== id);

    let nextActiveId = activeConversationId;
    let nextMessages = get().activeMessages;

    if (activeConversationId === id) {
      if (remaining.length > 0) {
        nextActiveId = remaining[0].id;
        nextMessages = remaining[0].messages;
      } else {
        nextActiveId = null;
        nextMessages = [];
      }
    }

    set({
      conversations: remaining,
      activeConversationId: nextActiveId,
      activeMessages: nextMessages,
    });
  },

  clearAllConversations: () => {
    set({
      conversations: [],
      activeConversationId: null,
      activeMessages: [],
    });
  },
}));
