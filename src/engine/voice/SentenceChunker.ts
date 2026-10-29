/**
 * SentenceBoundaryChunker splits streaming LLM tokens on punctuation boundaries (. ! ? \n)
 * to stream complete phonetic sentences directly to the TTS engine with minimal perceived latency.
 */
export class SentenceChunker {
  private buffer = '';
  private onSentenceCallback: (sentence: string) => void;

  constructor(onSentence: (sentence: string) => void) {
    this.onSentenceCallback = onSentence;
  }

  appendToken(token: string): void {
    this.buffer += token;

    // Check for terminal punctuation followed by space or newline
    const match = this.buffer.match(/^([\s\S]+?[.!?\n])(\s+|$)/);
    if (match) {
      const sentence = match[1].trim();
      if (sentence.length > 2) {
        this.onSentenceCallback(sentence);
      }
      this.buffer = this.buffer.slice(match[0].length);
    }
  }

  flush(): void {
    if (this.buffer.trim().length > 0) {
      this.onSentenceCallback(this.buffer.trim());
      this.buffer = '';
    }
  }

  reset(): void {
    this.buffer = '';
  }
}
