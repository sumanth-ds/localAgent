export interface RagChunk {
  id: string;
  docId: string;
  title: string;
  chunkIndex: number;
  text: string;
  tokens: string[];
}

export interface RagSearchResult {
  chunk: RagChunk;
  score: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'it', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'we', 'they',
]);

export function tokenizeForRag(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function chunkDocumentText(
  text: string,
  chunkSizeChars = 700,
  overlapChars = 120
): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  if (clean.length <= chunkSizeChars) return [clean];

  const chunks: string[] = [];
  const step = Math.max(100, chunkSizeChars - overlapChars);
  for (let start = 0; start < clean.length; start += step) {
    const slice = clean.slice(start, start + chunkSizeChars).trim();
    if (slice) {
      chunks.push(slice);
    }
    if (start + chunkSizeChars >= clean.length) break;
  }
  return chunks;
}

/**
 * 100% offline BM25-inspired local RAG engine for documents and notes.
 */
export class LocalRagEngine {
  private static instance: LocalRagEngine | null = null;
  private chunks: RagChunk[] = [];
  private docFreq = new Map<string, number>();

  static getInstance(): LocalRagEngine {
    if (!this.instance) {
      this.instance = new LocalRagEngine();
    }
    return this.instance;
  }

  static resetForTesting(): void {
    this.instance = null;
  }

  indexDocument(docId: string, title: string, content: string): number {
    this.removeDocument(docId);
    const parts = chunkDocumentText(content);
    const newChunks: RagChunk[] = parts.map((text, idx) => ({
      id: `${docId}#${idx}`,
      docId,
      title,
      chunkIndex: idx,
      text,
      tokens: tokenizeForRag(`${title} ${text}`),
    }));

    this.chunks.push(...newChunks);
    this.rebuildDocFreq();
    return newChunks.length;
  }

  removeDocument(docId: string): void {
    const before = this.chunks.length;
    this.chunks = this.chunks.filter((c) => c.docId !== docId);
    if (this.chunks.length !== before) {
      this.rebuildDocFreq();
    }
  }

  clear(): void {
    this.chunks = [];
    this.docFreq.clear();
  }

  getChunkCount(): number {
    return this.chunks.length;
  }

  private rebuildDocFreq(): void {
    this.docFreq.clear();
    for (const chunk of this.chunks) {
      const unique = new Set(chunk.tokens);
      for (const token of unique) {
        this.docFreq.set(token, (this.docFreq.get(token) ?? 0) + 1);
      }
    }
  }

  retrieve(query: string, topK = 3, maxTotalChars = 2400): RagSearchResult[] {
    if (this.chunks.length === 0) return [];
    const queryTokens = tokenizeForRag(query);
    if (queryTokens.length === 0) return [];

    const totalDocs = this.chunks.length;
    const avgLen =
      this.chunks.reduce((sum, c) => sum + c.tokens.length, 0) / Math.max(1, totalDocs);
    const k1 = 1.2;
    const b = 0.75;

    const scored: RagSearchResult[] = [];
    for (const chunk of this.chunks) {
      const tfMap = new Map<string, number>();
      for (const tok of chunk.tokens) {
        tfMap.set(tok, (tfMap.get(tok) ?? 0) + 1);
      }

      let score = 0;
      const docLen = Math.max(1, chunk.tokens.length);
      for (const qTok of queryTokens) {
        const tf = tfMap.get(qTok) ?? 0;
        if (tf === 0) continue;
        const df = this.docFreq.get(qTok) ?? 0;
        const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
        const norm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * docLen) / avgLen));
        score += idf * norm;
      }

      if (score > 0) {
        scored.push({ chunk, score });
      }
    }

    scored.sort((a, bScore) => bScore.score - a.score);

    const selected: RagSearchResult[] = [];
    let accumulatedChars = 0;
    for (const item of scored) {
      if (selected.length >= topK) break;
      if (accumulatedChars + item.chunk.text.length > maxTotalChars && selected.length > 0) {
        break;
      }
      selected.push(item);
      accumulatedChars += item.chunk.text.length;
    }

    return selected;
  }
}
