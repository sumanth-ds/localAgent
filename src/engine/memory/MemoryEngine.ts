import type { MemoryRecord } from '../../types/memory';

export type MemoryCommand =
  | { type: 'remember'; fact: string; scope: 'global' | 'project' | 'conversation' }
  | { type: 'forget'; query: string; scope?: 'global' | 'project' | 'conversation' | 'all' }
  | { type: 'list'; scope: 'global' | 'project' | 'conversation' }
  | { type: 'clear'; scope: 'project' | 'conversation' | 'all' }
  | { type: 'do_not_remember' };

export interface MemoryScopeContext { projectId?: string; conversationId?: string }
export interface AutoMemoryCandidate {
  factText: string;
  category: import('../../types/memory').MemoryCategory;
  kind: import('../../types/memory').MemoryKind;
  scope: 'global' | 'project' | 'conversation';
  confidence: number;
  importance: number;
}

/**
 * Lightweight local lexical retrieval plus explicit memory command parsing.
 */
export class MemoryEngine {
  static rankRelevantMemories(query: string, memories: MemoryRecord[], limit = 5): { memory: MemoryRecord; score: number; matched: number }[] {
    const now = Date.now();
    const active = memories.filter((memory) => memory.isActive && (!memory.expiresAt || memory.expiresAt > now));
    const terms = new Set(query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);
    if (!terms.size) {
      return active
        .map((memory) => ({ memory, score: memory.importance, matched: 0 }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }

    const scored = active.map((memory) => {
      const body = `${memory.factText} ${memory.category} ${memory.key || ''}`.toLowerCase();
      const matched = [...terms].filter((term) => body.includes(term)).length;
      const exact = body.includes(query.toLowerCase().trim()) ? 0.35 : 0;
      const relevance = matched ? matched / terms.size : 0;
      const recency = 1 / (1 + Math.max(0, now - memory.updatedAt) / (1000 * 60 * 60 * 24 * 90));
      const score = relevance * 0.48 + memory.importance * 0.22 + memory.confidence * 0.18 + recency * 0.12 + exact;
      return { memory, score, matched };
    });

    const lexicalMatches = scored
      .filter((item) => item.matched > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    if (lexicalMatches.length > 0) {
      return lexicalMatches;
    }

    // Category-aware fallback when no exact lexical keywords overlap (e.g. indirect profile/preference queries).
    const fallbackCategories = new Set(['PROFILE', 'PREFERENCE', 'INSTRUCTION']);
    return scored
      .filter(
        (item) =>
          fallbackCategories.has(item.memory.category) &&
          item.memory.importance >= 0.75 &&
          item.memory.confidence >= 0.7
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  static filterByScope(memories: MemoryRecord[], context: MemoryScopeContext, now = Date.now()): MemoryRecord[] {
    return memories.filter((memory) => memory.isActive && (!memory.expiresAt || memory.expiresAt > now) &&
      (memory.scope === 'global' || (memory.scope === 'project' && !!context.projectId && memory.projectId === context.projectId) ||
      (memory.scope === 'conversation' && !!context.conversationId && memory.conversationId === context.conversationId)));
  }

  static inferCategory(fact: string): import('../../types/memory').MemoryCategory {
    const lower = fact.toLowerCase();
    if (/\b(?:my name|i am|i'm|i live|i work as|i speak|my role|my job|i'm based)\b/.test(lower)) return 'PROFILE';
    if (/\b(prefer|like|want|style|format|favorite|favourite)\b/.test(lower)) return 'PREFERENCE';
    if (/\b(always|never|must|please|don't|do not)\b/.test(lower)) return 'INSTRUCTION';
    if (/\b(project|app|application|build|architecture|model|requirement|we decided|we chose)\b/.test(lower)) return 'PROJECT';
    if (/\b(workflow|usually|process|steps)\b/.test(lower)) return 'WORKFLOW';
    if (/\b(email|phone|contact|number)\b/.test(lower)) return 'CONTACT';
    if (/\b(research|learned|reference|source|definition|means)\b/.test(lower)) return 'KNOWLEDGE';
    if (/\b(name|age|city|timezone|language|location|profession|role)\b/.test(lower)) return 'PROFILE';
    return 'IMPORTANT_FACT';
  }

  static inferKind(fact: string): import('../../types/memory').MemoryKind {
    const lower = fact.toLowerCase();
    if (/\b(decided|decision|we will use|chosen)\b/.test(lower)) return 'decision';
    if (/\b(requirement|required|must support|needs to)\b/.test(lower)) return 'requirement';
    if (/\b(constraint|limited to|cannot|can't|must not)\b/.test(lower)) return 'constraint';
    if (/\b(prefer|preference|like)\b/.test(lower)) return 'preference';
    if (/\b(todo|to do|action item|need to do)\b/.test(lower)) return 'action_item';
    if (/\b(open question|unresolved|not decided|unknown)\b/.test(lower)) return 'open_question';
    if (/\b(file|document|url|link|reference)\b/.test(lower)) return 'reference';
    return 'fact';
  }

  /**
   * Save durable statements that are phrased as facts, preferences, workflows,
   * instructions, or project decisions from chat and voice input.
   * Ambiguous chat, questions, and sensitive contact/health/financial content are skipped.
   */
  static extractAutoMemoryCandidates(text: string): AutoMemoryCandidate[] {
    const raw = text.trim();
    if (!raw || raw.length > 500) return [];
    if (/\b(?:password|passcode|credit card|bank account|ssn|social security|diagnos(?:is|ed)|medical record|allerg(?:y|ies|ic)|medical condition|medication|prescription|my birthday|born on|years old|home address|street address|i live at|my address)\b/i.test(raw)) {
      return [];
    }

    // Split compound utterances / multiple sentences into individual declarative clauses
    const segments = raw
      .split(/(?:[.\n;]+|\s+and\s+(?:also\s+)?(?=i\s+|my\s+))/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);

    const patterns: Array<{
      pattern: RegExp;
      scope: 'global' | 'project' | 'conversation';
      category: import('../../types/memory').MemoryCategory;
      kind: import('../../types/memory').MemoryKind;
      importance: number;
    }> = [
      // Profile / Name
      { pattern: /^(?:my name (?:is|'s)|i am called|call me)\s+[\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){0,4}$/iu, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.95 },
      // Profile / Profession & Role
      { pattern: /^(?:i am|i'm|i work as)\s+(?:a |an )?(?:software|frontend|backend|fullstack|mobile|cloud|ai|devops|data|product|project|design|marketing|sales|student|teacher|doctor|nurse|engineer|developer|manager|founder|writer|researcher|analyst|consultant|parent|freelancer|lawyer|musician|artist|accountant)\b.{0,100}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.85 },
      // Profile / Location & Origin
      { pattern: /^(?:i live in|i'm based in|i am based in|i'm living in|i am from|i'm from)\s+.{2,80}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.8 },
      // Profile / Language
      { pattern: /^(?:i speak|my preferred language is|my native language is)\s+.{2,80}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.8 },
      // Profile / Birthday & Age
      { pattern: /^(?:my birthday is|i was born on|i am \d{1,3} years old|i'm \d{1,3} years old)\b.{0,80}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.85 },
      // Profile / Pets & Family
      { pattern: /^(?:my (?:dog|cat|pet|wife|husband|partner|child|son|daughter) (?:is|is named|'s name is)|i have a (?:dog|cat|pet) named)\s+.{2,80}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.8 },
      // Profile / Vehicle & Drive
      { pattern: /^(?:i drive|my car is)\s+(?:a |an )?.{2,80}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.75 },
      // Profile / Allergies
      { pattern: /^(?:i am allergic to|i have an allergy to)\s+.{2,80}$/i, scope: 'global', category: 'PROFILE', kind: 'fact', importance: 0.9 },
      // Preference / Likes, Dislikes, Favorites
      { pattern: /^(?:i prefer|i like|i love|i enjoy|i hate|i dislike|my preference is|my preferred .{2,32} is|my favorite .{2,32} is)\s+(?!to\b).{2,160}$/i, scope: 'global', category: 'PREFERENCE', kind: 'preference', importance: 0.85 },
      // Preference / Dietary
      { pattern: /^(?:i am|i'm)\s+(?:a |an )?(?:vegan|vegetarian|pescatarian)\b.{0,80}$/i, scope: 'global', category: 'PREFERENCE', kind: 'preference', importance: 0.85 },
      // Workflow
      { pattern: /^(?:i usually|i typically|my workflow is|i generally|i tend to)\s+.{3,160}$/i, scope: 'global', category: 'WORKFLOW', kind: 'fact', importance: 0.75 },
      // Instruction
      { pattern: /^(?:please always|always|never|do not ever|don't ever|please make sure to|make sure to)\s+.{3,160}$/i, scope: 'global', category: 'INSTRUCTION', kind: 'requirement', importance: 0.88 },
      // Project
      { pattern: /^(?:for this project,?\s+|this project (?:uses|requires|is built with|runs on)\s+|we (?:decided|chose|agreed) (?:to use |on )?).{3,180}$/i, scope: 'project', category: 'PROJECT', kind: 'decision', importance: 0.84 },
      // Conversation Action Items / Decisions
      { pattern: /^(?:(?:in this|for this) (?:chat|conversation),?\s+)?(?:we decided|our decision is|the plan is|our plan is|next step is|action item:|todo:).{3,180}$/i, scope: 'conversation', category: 'IMPORTANT_FACT', kind: 'decision', importance: 0.78 },
    ];

    const results: AutoMemoryCandidate[] = [];
    const seenTexts = new Set<string>();

    for (const segment of segments) {
      // Strip leading conversational preambles
      const cleaned = segment
        .replace(/^[,\s.!?]+/, '')
        .replace(/[,\s.!?]+$/, '')
        .replace(/^(?:hey (?:agent|there|assistant)|hello|hi|by the way|also|fyi|just so you know|please note(?: that)?|keep in mind(?: that)?|to let you know|note that|i wanted to say that|remember(?: that)?)[, ]*/i, '')
        .trim();

      // Skip questions and inquiries
      if (!cleaned || cleaned.endsWith('?') || /^(?:what|who|where|when|why|how|do i|am i|did i|does|is there|can you tell me|remind me|could you|would you)\b/i.test(cleaned)) {
        continue;
      }

      for (const p of patterns) {
        if (p.pattern.test(cleaned)) {
          const lower = cleaned.toLowerCase();
          if (!seenTexts.has(lower)) {
            seenTexts.add(lower);
            results.push({
              factText: cleaned,
              category: p.category,
              kind: p.kind,
              scope: p.scope,
              confidence: 0.85,
              importance: p.importance,
            });
          }
          break;
        }
      }
    }

    return results;
  }

  static extractAutoMemoryCandidate(text: string): AutoMemoryCandidate | null {
    const list = this.extractAutoMemoryCandidates(text);
    return list.length > 0 ? list[0] : null;
  }

  static extractPersonalName(factText: string): string | null {
    const match = factText.trim().match(/^(?:my name (?:is|'s)|i am called|call me)\s+([\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){0,4})[.!]?$/iu);
    return match?.[1]?.trim() || null;
  }

  static parseCommand(text: string): MemoryCommand | null {
    const value = text.trim().replace(/^hey agent[, ]*/i, '');
    const lower = value.toLowerCase();
    if (/^(?:don't|do not) remember this\.?$/.test(lower)) return { type: 'do_not_remember' };

    if (/^(?:what do you remember(?: about (?:me|myself))?|what do you know about me|show my global memories|list global memories)\??$/i.test(value)) {
      return { type: 'list', scope: 'global' };
    }
    if (/^(?:what do you remember about (?:this|the) project|show project memories|list project memories)\??$/i.test(value)) {
      return { type: 'list', scope: 'project' };
    }
    if (/^(?:what do you remember about (?:this )?conversation|show conversation memories|list conversation memories)\??$/i.test(value)) {
      return { type: 'list', scope: 'conversation' };
    }
    if (/^(?:forget everything about (?:this|the) project|forget this project|clear project memory)\.?$/i.test(value)) return { type: 'clear', scope: 'project' };
    if (/^(?:forget this conversation|clear this conversation(?:'s)? memory)\.?$/i.test(value)) return { type: 'clear', scope: 'conversation' };
    if (/^(?:delete all my memories|forget everything|clear all memories)\.?$/i.test(value)) return { type: 'clear', scope: 'all' };
    if (/^(?:forget that|forget this)\.?$/i.test(value)) return { type: 'forget', query: '' };

    const forget = value.match(/^(?:please )?(?:forget|remove|delete) (?:that )?(?:i |my )?(.+?)(?: from memory)?[?.!]*$/i);
    if (forget) return { type: 'forget', query: forget[1].trim() };

    const projectRemember = value.match(/^(?:please )?remember (?:that )?(.+?) for (?:this|the) project[.!]*$/i) ||
      value.match(/^(?:please )?remember (?:for (?:this|the) project that )(.+?)[.!]*$/i);
    if (projectRemember) return { type: 'remember', fact: projectRemember[1].trim(), scope: 'project' };
    const conversationRemember = value.match(/^(?:please )?remember (?:that )?(.+?) for (?:this|the) conversation[.!]*$/i) ||
      value.match(/^(?:please )?remember (?:for (?:this|the) conversation that )(.+?)[.!]*$/i);
    if (conversationRemember) return { type: 'remember', fact: conversationRemember[1].trim(), scope: 'conversation' };
    if (/^remember this for (?:this|the) project\.?$/i.test(value)) return { type: 'remember', fact: 'this', scope: 'project' };
    if (/^remember this for (?:this|the) conversation\.?$/i.test(value)) return { type: 'remember', fact: 'this', scope: 'conversation' };
    if (
      !value.trim().endsWith('?') &&
      !/^(?:please )?remember\s+(?:when|what|where|why|how|who|if|whether)\b/i.test(value)
    ) {
      const globalRemember =
        value.match(/^(?:please )?remember(?:\s+that)?\s+(.+?)[.!]*$/i) ||
        value.match(/^remember:\s*(.+)$/i);
      if (globalRemember) return { type: 'remember', fact: globalRemember[1].trim(), scope: 'global' };
    }
    const saveToMemory = value.match(/^(?:please )?save (?:this|that|it) to memory[: ]*(.*)$/i);
    if (saveToMemory?.[1]?.trim()) return { type: 'remember', fact: saveToMemory[1].trim(), scope: 'global' };
    return null;
  }

  /**
   * Ranks candidate memories against a user query using token overlap and recency weighting.
   */
  static rankMemories(query: string, memories: MemoryRecord[], topK = 3): MemoryRecord[] {
    const queryTokens = new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .split(/\s+/)
        .filter((t) => t.length > 2)
    );

    if (queryTokens.size === 0) return memories.slice(0, topK);

    const scored = memories.map((mem) => {
      const factTokens = mem.factText
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .split(/\s+/);

      let matchCount = 0;
      for (const token of factTokens) {
        if (queryTokens.has(token)) {
          matchCount++;
        }
      }

      // If no tokens match, the memory has zero relevance to the query
      if (matchCount === 0) {
        return { mem, score: 0 };
      }

      // Hybrid score: keyword relevance + confidence weighting
      const relevance = (matchCount / Math.max(1, queryTokens.size)) * 0.7 + mem.confidence * 0.3;

      return { mem, score: relevance };
    });

    return scored
      .filter((s) => s.score > 0.25)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((s) => s.mem);
  }

  /**
   * Evaluates if a user's spoken input represents an explicit instruction to commit a fact to memory.
   */
  static extractMemoryIntent(text: string): { isMemoryIntent: boolean; factText: string } {
    const patterns = [
      /^remember\s+that\s+(.*)/i,
      /^remember:\s*(.*)/i,
      /^please\s+remember\s+(.*)/i,
      /^note\s+that\s+(.*)/i,
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        return {
          isMemoryIntent: true,
          factText: match[1].trim(),
        };
      }
    }

    return {
      isMemoryIntent: false,
      factText: '',
    };
  }
}
