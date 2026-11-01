import type { ConversationContextMessage, MemoryRecord, MemoryRetrievalDiagnostic } from '../../types/memory';
import { useMemoryStore } from '../../state/useMemoryStore';
import { PromptSanitizer } from '../ai/PromptSanitizer';

export interface BuiltMemoryContext {
  recentMessages: ConversationContextMessage[];
  memories: MemoryRecord[];
  diagnostics: MemoryRetrievalDiagnostic[];
}

const CURRENT_PROJECT_ID = 'local-private-ai';

/** Builds a compact current-chat window plus only memories relevant to this turn. */
export class ContextManager {
  static build(userMessage: string, messages: ConversationContextMessage[], conversationId: string | null): BuiltMemoryContext {
    const recentMessages = messages.filter((message) => message.text.trim()).slice(-9)
      .filter((message, index, filtered) => !(index === filtered.length - 1 && message.sender === 'user' && message.text.trim() === userMessage.trim()))
      .map((message) => ({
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
