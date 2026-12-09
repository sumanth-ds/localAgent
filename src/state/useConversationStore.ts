import { create } from 'zustand';
import type { ToolInvocationRecord } from '../types/tools';
import type { AgentActionPayload } from '../types/agentControl';
import type { ChatMessageItem, Conversation, InferenceSource } from '../types/conversation';
import { LocalConversationRepository } from '../engine/storage/LocalConversationRepository';
import { removePersistedAttachment } from '../engine/documents/ChatAttachmentStorage';

export type { ChatMessageItem, Conversation };

interface ConversationStore {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeMessages: ChatMessageItem[];
  hydrated: boolean;
  storageError: string | null;

  createConversation: (initialTitle?: string) => string;
  setActiveConversation: (id: string) => void;
  addMessage: (message: Omit<ChatMessageItem, 'id' | 'timestamp'>) => string;
  updateStreamingMessage: (token: string) => void;
  finalizeStreamingMessage: (
    finalText?: string,
    toolInvocations?: ToolInvocationRecord[],
    actionPayload?: AgentActionPayload,
    isError?: boolean,
    retryPrompt?: string,
    inferenceBackend?: string,
    modelLabel?: string,
    inferenceSource?: InferenceSource
  ) => void;
  toggleMessageLike: (messageId: string) => void;
  updateMessageActionState: (
    messageId: string,
    state: AgentActionPayload['state'],
    errorMessage?: string
  ) => void;
  renameConversation: (id: string, newTitle: string) => void;
  deleteConversation: (id: string) => void;
  clearAllConversations: () => Promise<void>;
}

const DEFAULT_CONVERSATION_ID = 'conv_default';

const initialConversations: Conversation[] = [
  {
    id: DEFAULT_CONVERSATION_ID,
    title: 'New Conversation',
    lastMessageSnippet: 'Start a private conversation',
    updatedAt: Date.now(),
    messages: [],
  },
];

export const useConversationStore = create<ConversationStore>((set, get) => ({
  conversations: initialConversations,
  activeConversationId: DEFAULT_CONVERSATION_ID,
  activeMessages: initialConversations[0].messages,
  hydrated: false,
  storageError: null,

  createConversation: (initialTitle = 'New Conversation') => {
    const { activeConversationId, conversations } = get();
    const existingEmpty =
      conversations.find((c) => c.id === activeConversationId && c.messages.length === 0) ??
      conversations.find((c) => c.messages.length === 0);

    if (existingEmpty) {
      set({
        activeConversationId: existingEmpty.id,
        activeMessages: [],
      });
      return existingEmpty.id;
    }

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
    return fullMsg.id;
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
    retryPrompt?: string,
    inferenceBackend?: string,
    modelLabel?: string,
    inferenceSource?: InferenceSource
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
        retryPrompt: retryPrompt ?? lastMsg.retryPrompt,
        inferenceBackend,
        modelLabel,
        inferenceSource: inferenceSource ?? lastMsg.inferenceSource ?? 'unknown',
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

  toggleMessageLike: (messageId: string) => {
    const { activeConversationId, conversations, activeMessages } = get();
    const updatedMessages = activeMessages.map((m) =>
      m.id === messageId ? { ...m, liked: !m.liked } : m
    );
    const updatedConversations = conversations.map((c) =>
      c.id === activeConversationId ? { ...c, messages: updatedMessages } : c
    );
    set({
      activeMessages: updatedMessages,
      conversations: updatedConversations,
    });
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

  renameConversation: (id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const { conversations } = get();
    const updated = conversations.map((c) =>
      c.id === id ? { ...c, title: trimmed, updatedAt: Date.now() } : c
    );
    set({ conversations: updated });
  },

  deleteConversation: (id: string) => {
    const { conversations, activeConversationId } = get();
    const deletedConversation = conversations.find((conversation) => conversation.id === id);
    const remaining = conversations.filter((c) => c.id !== id);
    const orphanedAttachments = deletedConversation?.messages.flatMap((message) => message.attachments || []) || [];
    if (orphanedAttachments.length > 0) {
      void Promise.all(orphanedAttachments.map(removePersistedAttachment)).catch((error: unknown) => {
        console.warn('[Conversations] Could not remove deleted conversation attachments:', error);
      });
    }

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

  clearAllConversations: async () => {
    clearConversationSaveTimer();
    suppressConversationPersistence = true;
    set({
      conversations: [],
      activeConversationId: null,
      activeMessages: [],
    });
    suppressConversationPersistence = false;
    try {
      await LocalConversationRepository.clear();
      set({ storageError: null });
    } catch (error) {
      console.warn('[Conversations] Could not securely erase conversation history:', error);
      set({ storageError: 'Conversation history could not be securely erased.' });
      throw error;
    }
  },
}));

let conversationHydrationPromise: Promise<void> | null = null;
let conversationSaveTimer: ReturnType<typeof setTimeout> | null = null;
let suppressConversationPersistence = false;
let conversationLoadFailed = false;

export function hydrateConversationStore(): Promise<void> {
  if (conversationHydrationPromise) return conversationHydrationPromise;
  if (useConversationStore.getState().hydrated && !useConversationStore.getState().storageError) {
    return Promise.resolve();
  }
  conversationHydrationPromise = LocalConversationRepository.load().then(({ snapshot, error }) => {
    if (snapshot) {
      conversationLoadFailed = false;
      const active = snapshot.conversations.find((conversation) => conversation.id === snapshot.activeConversationId);
      suppressConversationPersistence = true;
      useConversationStore.setState({
        conversations: snapshot.conversations,
        activeConversationId: snapshot.activeConversationId,
        activeMessages: active?.messages ?? [],
        hydrated: true,
        storageError: null,
      });
      suppressConversationPersistence = false;
    } else {
      conversationLoadFailed = !!error;
      useConversationStore.setState({
        hydrated: true,
        storageError: error || null,
      });
    }
  }).catch((error: unknown) => {
    conversationLoadFailed = true;
    console.warn('[Conversations] Could not hydrate conversation history:', error);
    useConversationStore.setState({
      hydrated: true,
      storageError: error instanceof Error ? error.message : 'Could not load encrypted conversation history.',
    });
  }).finally(() => {
    conversationHydrationPromise = null;
  });
  return conversationHydrationPromise;
}

export async function retryConversationStorage(): Promise<void> {
  const state = useConversationStore.getState();
  if (conversationLoadFailed) {
    await hydrateConversationStore();
    return;
  }
  await LocalConversationRepository.save({
    conversations: state.conversations,
    activeConversationId: state.activeConversationId,
  });
  useConversationStore.setState({ storageError: null });
}

useConversationStore.subscribe((state, previousState) => {
  if (suppressConversationPersistence || !state.hydrated || state.storageError) return;
  if (state.conversations === previousState.conversations &&
      state.activeConversationId === previousState.activeConversationId) return;
  clearConversationSaveTimer();
  conversationSaveTimer = setTimeout(() => {
    conversationSaveTimer = null;
    void LocalConversationRepository.save({
      conversations: useConversationStore.getState().conversations,
      activeConversationId: useConversationStore.getState().activeConversationId,
    }).then(
      () => useConversationStore.setState({ storageError: null }),
      (error: unknown) => {
        console.warn('[Conversations] Could not persist encrypted history:', error);
        useConversationStore.setState({
          storageError: 'Conversation history could not be securely saved on this device.',
        });
      },
    );
  }, 500);
});

function clearConversationSaveTimer() {
  if (conversationSaveTimer) clearTimeout(conversationSaveTimer);
  conversationSaveTimer = null;
}
