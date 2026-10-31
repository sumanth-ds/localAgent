/**
 * SentenceBoundaryChunker splits streaming LLM tokens on punctuation boundaries (. ! ? \n)
 * to stream complete phonetic sentences directly to the TTS engine with minimal perceived latency.
 */
export class SentenceChunker {
  private buffer = '';
  private onSentenceCallback: (sentence: string) => void;
  private firstPhraseSent = false;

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
        this.firstPhraseSent = true;
      }
      this.buffer = this.buffer.slice(match[0].length);
    }

    // Begin playback as soon as four complete words are available. The first
    // chunk is kept intact at whitespace boundaries, while later chunks wait
    // for natural punctuation so TTS does not sound unnaturally fragmented.
    if (!this.firstPhraseSent) {
      const firstPhrase = this.buffer.match(/^\s*(\S+(?:\s+\S+){3})\s+/);
      if (firstPhrase) {
        this.onSentenceCallback(firstPhrase[1].trim());
        this.buffer = this.buffer.slice(firstPhrase[0].length);
        this.firstPhraseSent = true;
      }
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
    this.firstPhraseSent = false;
  }
}
