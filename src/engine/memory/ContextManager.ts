import type { ConversationContextMessage, MemoryRecord, MemoryRetrievalDiagnostic } from '../../types/memory';
import { useMemoryStore } from '../../state/useMemoryStore';
import { PromptSanitizer } from '../ai/PromptSanitizer';

export interface ContextBuildOptions {
  currentUserMessageId?: string;
  rawUserMessage?: string;
}

export interface BuiltMemoryContext {
  recentMessages: ConversationContextMessage[];
  memories: MemoryRecord[];
  diagnostics: MemoryRetrievalDiagnostic[];
}

const CURRENT_PROJECT_ID = 'local-private-ai';

/** Builds a compact current-chat window plus only memories relevant to this turn. */
export class ContextManager {
  static build(
    userMessage: string,
    messages: Array<ConversationContextMessage & { id?: string; isStreaming?: boolean }>,
    conversationId: string | null,
    options?: ContextBuildOptions
  ): BuiltMemoryContext {
    const nonEmpty = messages.filter((message) => !message.isStreaming && message.text.trim());
    const currentId = options?.currentUserMessageId;
    const normalizedUser = userMessage.trim();
    const normalizedRaw = options?.rawUserMessage?.trim();

    let deduplicated = nonEmpty;
    if (currentId && nonEmpty.some((message) => message.id === currentId)) {
      deduplicated = nonEmpty.filter((message) => message.id !== currentId);
    } else if (nonEmpty.length > 0) {
      const lastIndex = nonEmpty.length - 1;
      const last = nonEmpty[lastIndex];
      const lastText = last.text.trim();
      const matchesCurrent =
        last.sender === 'user' &&
        (lastText === normalizedUser || (normalizedRaw !== undefined && lastText === normalizedRaw));
      if (matchesCurrent) {
        deduplicated = nonEmpty.slice(0, lastIndex);
      }
    }

    const recentMessages = deduplicated.slice(-9).map((message) => ({
      sender: message.sender,
      text: PromptSanitizer.sanitizeObservation(message.text.slice(0, 800)),
    }));
    const storedMemories = useMemoryStore.getState().getRelevantMemories(userMessage, {
      projectId: CURRENT_PROJECT_ID,
      conversationId: conversationId || undefined,
    }, 5);
    const memories = storedMemories.map((memory) => ({
      ...memory,
      factText: PromptSanitizer.sanitizeObservation(memory.factText),
    }));
    const diagnostics = useMemoryStore.getState().lastRetrievalDiagnostics;
    useMemoryStore.getState().recordMemoryUse(memories.map((memory) => memory.id));
    useMemoryStore.getState().recordContextBuild(conversationId, messages.length, recentMessages.length);
    return { recentMessages, memories, diagnostics };
  }
}

export { CURRENT_PROJECT_ID };
