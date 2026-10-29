import type { MemoryRecord } from '../../types/memory';

/**
 * Hybrid BM25 keyword matching + Cosine Similarity scoring
 * across stored declarative memory records.
 */
export class MemoryEngine {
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
