/**
 * Inverted token index for fast offline full-text search (>10k records)
 * without requiring native SQLite compilation in Expo Go / Node test runners.
 */
export class LocalSearchIndex<T extends { id: string }> {
  private docs = new Map<string, T>();
  private postings = new Map<string, Set<string>>();
  private docTokens = new Map<string, string[]>();

  constructor(private readonly extractText: (doc: T) => string) {}

  private tokenize(text: string): string[] {
    return Array.from(
      new Set(
        text
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2)
      )
    );
  }

  upsert(doc: T): void {
    this.remove(doc.id);
    this.docs.set(doc.id, doc);
    const tokens = this.tokenize(this.extractText(doc));
    this.docTokens.set(doc.id, tokens);
    for (const token of tokens) {
      let set = this.postings.get(token);
      if (!set) {
        set = new Set<string>();
        this.postings.set(token, set);
      }
      set.add(doc.id);
    }
  }

  remove(id: string): void {
    const prevTokens = this.docTokens.get(id);
    if (prevTokens) {
      for (const token of prevTokens) {
        const set = this.postings.get(token);
        if (set) {
          set.delete(id);
          if (set.size === 0) {
            this.postings.delete(token);
          }
        }
      }
      this.docTokens.delete(id);
    }
    this.docs.delete(id);
  }

  clear(): void {
    this.docs.clear();
    this.postings.clear();
    this.docTokens.clear();
  }

  size(): number {
    return this.docs.size;
  }

  search(query: string, limit = 25): T[] {
    const qTokens = this.tokenize(query);
    if (qTokens.length === 0) return [];

    const scores = new Map<string, number>();
    for (const qTok of qTokens) {
      const exactMatches = this.postings.get(qTok);
      if (exactMatches) {
        for (const id of exactMatches) {
          scores.set(id, (scores.get(id) ?? 0) + 2);
        }
      }
      // Prefix matching for partial words (e.g. "sched" -> "schedule")
      if (qTok.length >= 3) {
        for (const [token, ids] of this.postings.entries()) {
          if (token !== qTok && token.startsWith(qTok)) {
            for (const id of ids) {
              scores.set(id, (scores.get(id) ?? 0) + 1);
            }
          }
        }
      }
    }

    return Array.from(scores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => this.docs.get(id))
      .filter((doc): doc is T => Boolean(doc));
  }
}
