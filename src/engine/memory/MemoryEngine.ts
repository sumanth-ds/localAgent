import type { MemoryRecord } from '../../types/memory';

export type MemoryCommand =
  | { type: 'remember'; fact: string; scope: 'global' | 'project' | 'conversation' }
  | { type: 'forget'; query: string; scope?: 'global' | 'project' | 'conversation' | 'all' }
  | { type: 'list'; scope: 'global' | 'project' | 'conversation' }
  | { type: 'clear'; scope: 'project' | 'conversation' | 'all' }
  | { type: 'do_not_remember' };

export interface MemoryScopeContext { projectId?: string; conversationId?: string }

/**
 * Lightweight local lexical retrieval plus explicit memory command parsing.
 */
export class MemoryEngine {
  static rankRelevantMemories(query: string, memories: MemoryRecord[], limit = 5): { memory: MemoryRecord; score: number; matched: number }[] {
    const terms = new Set(query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);
    if (!terms.size) return memories.map((memory) => ({ memory, score: memory.importance, matched: 0 }))
      .sort((a, b) => b.score - a.score).slice(0, limit);
    const now = Date.now();
    return memories.map((memory) => {
      const body = `${memory.factText} ${memory.category} ${memory.key || ''}`.toLowerCase();
      const matched = [...terms].filter((term) => body.includes(term)).length;
      const exact = body.includes(query.toLowerCase().trim()) ? 0.35 : 0;
      const relevance = matched ? matched / terms.size : 0;
      const recency = 1 / (1 + Math.max(0, now - memory.updatedAt) / (1000 * 60 * 60 * 24 * 90));
      const score = relevance * 0.48 + memory.importance * 0.22 + memory.confidence * 0.18 + recency * 0.12 + exact;
      return { memory, score, matched };
    }).filter((item) => item.matched > 0 || item.score >= 0.68)
      .sort((a, b) => b.score - a.score).slice(0, limit);
  }

  static filterByScope(memories: MemoryRecord[], context: MemoryScopeContext, now = Date.now()): MemoryRecord[] {
    return memories.filter((memory) => memory.isActive && (!memory.expiresAt || memory.expiresAt > now) &&
      (memory.scope === 'global' || (memory.scope === 'project' && !!context.projectId && memory.projectId === context.projectId) ||
      (memory.scope === 'conversation' && !!context.conversationId && memory.conversationId === context.conversationId)));
  }

  static inferCategory(fact: string): import('../../types/memory').MemoryCategory {
    const lower = fact.toLowerCase();
    if (/\b(prefer|like|want|style|format)\b/.test(lower)) return 'PREFERENCE';
    if (/\b(always|never|must|please)\b/.test(lower)) return 'INSTRUCTION';
    if (/\b(project|app|application|build|architecture|model|requirement)\b/.test(lower)) return 'PROJECT';
    if (/\b(workflow|usually|process|steps)\b/.test(lower)) return 'WORKFLOW';
    if (/\b(email|phone|contact|number)\b/.test(lower)) return 'CONTACT';
    if (/\b(name|age|city|timezone|language)\b/.test(lower)) return 'PROFILE';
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
    const globalRemember = value.match(/^(?:please )?remember (?:that )(.+?)[.!]*$/i) || value.match(/^remember:\s*(.+)$/i);
    if (globalRemember) return { type: 'remember', fact: globalRemember[1].trim(), scope: 'global' };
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
    const lower = text.toLowerCase();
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
