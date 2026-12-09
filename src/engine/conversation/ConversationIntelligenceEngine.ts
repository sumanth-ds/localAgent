import { NativeModules } from 'react-native';

export type FollowUpIntent =
  | 'DIRECT_QUERY'
  | 'EXPLAIN_PREVIOUS_ITEM'
  | 'ELABORATE_REASON'
  | 'REVISE_CONCISE'
  | 'CORRECT_PREVIOUS'
  | 'CONTINUE_PREVIOUS'
  | 'CLEAR_CONTEXT';

export interface ContextResolution {
  intent: FollowUpIntent;
  resolvedUtterance: string;
  confidence: number;
  requiresClarification: boolean;
  clarificationQuestion: string | null;
}

export interface ConversationTurnRecord {
  id: string;
  conversationId: string;
  userText: string;
  assistantFullText?: string | null;
  assistantSpokenText?: string | null;
  status: 'RECOGNIZED' | 'PROCESSING' | 'COMPLETED' | 'INTERRUPTED' | 'CANCELLED' | 'FAILED';
  source: 'VOICE_MIC' | 'TEXT_CHAT' | 'SYSTEM_INTENT';
  createdAt: number;
}

const NativeConversation = NativeModules?.ConversationNativeModule;

/**
 * Conversation Intelligence Engine.
 * Serves BOTH Chat Screen and Voice Mode with unified context resolution,
 * follow-up understanding, and encrypted conversation history.
 */
export class ConversationIntelligenceEngine {
  private static instance: ConversationIntelligenceEngine | null = null;

  static getInstance(): ConversationIntelligenceEngine {
    if (!this.instance) {
      this.instance = new ConversationIntelligenceEngine();
    }
    return this.instance;
  }

  /**
   * Resolves follow-up queries, ordinals ("the second one"), pronouns ("it"),
   * and corrections against recent conversation history.
   */
  async resolveContext(
    conversationId: string,
    rawUtterance: string,
    fallbackHistory?: { userText: string; assistantText?: string }[]
  ): Promise<ContextResolution> {
    if (NativeConversation?.resolveContext) {
      try {
        return await NativeConversation.resolveContext(conversationId, rawUtterance);
      } catch (e) {
        console.warn('[ConversationIntelligenceEngine] Native resolveContext failed, falling back:', e);
      }
    }

    return this.resolveLocally(rawUtterance, fallbackHistory);
  }

  /**
   * Pairs completed user and assistant messages into chronological turns,
   * excluding empty/streaming placeholders and the current in-flight user message.
   */
  static buildTurnHistory(
    messages: Array<{
      id?: string;
      sender: 'user' | 'assistant';
      text: string;
      isStreaming?: boolean;
    }>,
    options?: {
      excludeMessageId?: string;
      currentUserText?: string;
    }
  ): { userText: string; assistantText?: string }[] {
    const turns: { userText: string; assistantText?: string }[] = [];
    let pendingUserText: string | null = null;

    for (const msg of messages) {
      if (msg.sender === 'user') {
        if (options?.excludeMessageId && msg.id === options.excludeMessageId) {
          continue;
        }
        const trimmed = msg.text.trim();
        if (!trimmed) continue;
        if (pendingUserText !== null) {
          turns.push({ userText: pendingUserText, assistantText: '' });
        }
        pendingUserText = trimmed;
      } else if (msg.sender === 'assistant') {
        if (msg.isStreaming) continue;
        const trimmed = msg.text.trim();
        if (!trimmed) continue;
        if (pendingUserText !== null) {
          turns.push({ userText: pendingUserText, assistantText: trimmed });
          pendingUserText = null;
        } else {
          turns.push({ userText: '', assistantText: trimmed });
        }
      }
    }

    if (pendingUserText !== null) {
      const currentTrimmed = options?.currentUserText?.trim();
      if (!currentTrimmed || pendingUserText !== currentTrimmed) {
        turns.push({ userText: pendingUserText, assistantText: '' });
      }
    }

    return turns;
  }

  /**
   * Deterministic local resolver used as universal fallback and in test environments.
   */
  resolveLocally(
    rawUtterance: string,
    history?: { userText: string; assistantText?: string }[]
  ): ContextResolution {
    const trimmed = rawUtterance.trim();
    const lower = trimmed.toLowerCase();
    const lastTurn =
      history && history.length > 0
        ? [...history].reverse().find((t) => (t.assistantText || '').trim().length > 0) ||
          history[history.length - 1]
        : null;

    // 1. Clear context / Forget that
    if (
      lower === 'forget that' ||
      lower === 'start over' ||
      lower === 'clear context' ||
      lower === 'clear memory'
    ) {
      return {
        intent: 'CLEAR_CONTEXT',
        resolvedUtterance: 'Clear the current conversational context.',
        confidence: 0.98,
        requiresClarification: false,
        clarificationQuestion: null,
      };
    }

    // 2. Make it shorter
    if (
      lower.includes('make it shorter') ||
      lower.includes('too long') ||
      lower.includes('summarize that') ||
      lower.includes('be more concise')
    ) {
      const target = lastTurn?.assistantText || '';
      if (target.length > 0) {
        return {
          intent: 'REVISE_CONCISE',
          resolvedUtterance: `Please summarize your previous answer more concisely: "${target}"`,
          confidence: 0.95,
          requiresClarification: false,
          clarificationQuestion: null,
        };
      }
      return {
        intent: 'DIRECT_QUERY',
        resolvedUtterance: trimmed,
        confidence: 0.5,
        requiresClarification: true,
        clarificationQuestion: 'What would you like me to make shorter?',
      };
    }

    // 3. Why?
    if (lower === 'why' || lower === 'why?' || lower === 'why is that' || lower === 'why is that?') {
      const target = lastTurn?.assistantText || '';
      if (target.length > 0) {
        return {
          intent: 'ELABORATE_REASON',
          resolvedUtterance: `Why is that the case regarding: "${target}"?`,
          confidence: 0.92,
          requiresClarification: false,
          clarificationQuestion: null,
        };
      }
      return {
        intent: 'DIRECT_QUERY',
        resolvedUtterance: trimmed,
        confidence: 0.4,
        requiresClarification: true,
        clarificationQuestion: 'Could you specify what you are asking why about?',
      };
    }

    // 4. Continue / Go on
    if (lower === 'continue' || lower === 'go on' || lower === 'more' || lower === 'tell me more') {
      const target = lastTurn?.assistantText || '';
      return {
        intent: 'CONTINUE_PREVIOUS',
        resolvedUtterance: `Please continue where you left off regarding: "${target}"`,
        confidence: 0.9,
        requiresClarification: false,
        clarificationQuestion: null,
      };
    }

    // 5. Ordinal reference: "the second one", "explain the first one"
    const ordinalMap: Record<string, number> = {
      first: 0,
      '1st': 0,
      second: 1,
      '2nd': 1,
      third: 2,
      '3rd': 2,
      last: -1,
    };

    let matchedOrdinal: number | null = null;
    for (const [word, idx] of Object.entries(ordinalMap)) {
      if (lower.includes(word)) {
        matchedOrdinal = idx;
        break;
      }
    }

    if (matchedOrdinal !== null && lastTurn?.assistantText) {
      const candidates = this.extractListCandidates(lastTurn.assistantText);
      const selected =
        matchedOrdinal === -1
          ? candidates[candidates.length - 1]
          : candidates[matchedOrdinal];

      if (selected) {
        const topic = this.extractActiveTopic(lastTurn.userText);
        return {
          intent: 'EXPLAIN_PREVIOUS_ITEM',
          resolvedUtterance: `Explain the ${selected} limitation/aspect of ${topic}.`,
          confidence: 0.94,
          requiresClarification: false,
          clarificationQuestion: null,
        };
      } else if (candidates.length > 1) {
        return {
          intent: 'EXPLAIN_PREVIOUS_ITEM',
          resolvedUtterance: trimmed,
          confidence: 0.65,
          requiresClarification: true,
          clarificationQuestion: `Did you mean ${candidates.slice(0, 2).join(' or ')}?`,
        };
      }
    }

    // 6. Topic Correction: "No, I meant Android"
    if (lower.startsWith('no, i meant ') || lower.startsWith('i meant ')) {
      const corrected = trimmed.replace(/^(no,\s*)?i meant\s+/i, '').trim();
      return {
        intent: 'CORRECT_PREVIOUS',
        resolvedUtterance: `Correcting previous request with: "${corrected}".`,
        confidence: 0.91,
        requiresClarification: false,
        clarificationQuestion: null,
      };
    }

    // 7. Direct standalone query
    return {
      intent: 'DIRECT_QUERY',
      resolvedUtterance: trimmed,
      confidence: 1.0,
      requiresClarification: false,
      clarificationQuestion: null,
    };
  }

  private extractListCandidates(text: string): string[] {
    const includeMatch = text.match(/(?:include|including|such as|are)\s+([^.]*)/i);
    if (includeMatch && includeMatch[1]) {
      return includeMatch[1]
        .split(/,\s*|\s+and\s+/)
        .map((s) => s.trim().replace(/^and\s+/i, ''))
        .filter((s) => s.length > 0);
    }
    return text
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter((s) => s.split(' ').length <= 4 && s.length > 0);
  }

  private extractActiveTopic(userText: string): string {
    return userText
      .replace(/^(explain|what is|how does|tell me about|what are)\s+/i, '')
      .replace(/\s+(work|function|mean)\??$/i, '')
      .trim();
  }

  /**
   * Registers a new turn in SQLite (both Voice and Chat).
   */
  async startTurn(
    conversationId: string,
    userText: string,
    source: 'VOICE_MIC' | 'TEXT_CHAT' = 'TEXT_CHAT'
  ): Promise<ConversationTurnRecord | null> {
    if (NativeConversation?.startTurn) {
      try {
        return await NativeConversation.startTurn(conversationId, userText, source);
      } catch (e) {
        console.warn('[ConversationIntelligenceEngine] Failed startTurn natively:', e);
      }
    }
    return {
      id: `turn_${Date.now()}`,
      conversationId,
      userText,
      status: 'PROCESSING',
      source,
      createdAt: Date.now(),
    };
  }

  /**
   * Finalizes turn when generation completes.
   */
  async completeTurn(
    turnId: string,
    conversationId: string,
    fullResponse: string,
    spokenResponse?: string
  ): Promise<boolean> {
    if (NativeConversation?.completeTurn) {
      try {
        return await NativeConversation.completeTurn(
          turnId,
          conversationId,
          fullResponse,
          spokenResponse ?? fullResponse
        );
      } catch (e) {
        console.warn('[ConversationIntelligenceEngine] Failed completeTurn natively:', e);
      }
    }
    return true;
  }

  /**
   * Interrupted turn scrubber: preserves only spoken text in database history.
   */
  async interruptTurn(
    turnId: string,
    conversationId: string,
    spokenResponse: string | null
  ): Promise<boolean> {
    if (NativeConversation?.interruptTurn) {
      try {
        return await NativeConversation.interruptTurn(turnId, conversationId, spokenResponse);
      } catch (e) {
        console.warn('[ConversationIntelligenceEngine] Failed interruptTurn natively:', e);
      }
    }
    return true;
  }
}
