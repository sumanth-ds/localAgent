const COMMON_ABBREVIATIONS = /^(?:mr|mrs|ms|dr|prof|sr|jr|vs|etc|e\.g|i\.e|a\.m|p\.m|gen|col|capt|lt|sgt|rev|dept|univ|approx|govt|corp|inc|ltd)$/i;

function isAbbreviationOrDecimal(text: string): boolean {
  // Check decimals or version numbers like "3.14" or "v1.0"
  if (/\d+\.[a-zA-Z0-9]*$/.test(text)) {
    return true;
  }
  // Extract token before final period
  const match = text.match(/(?:^|\s|\()([A-Za-z.]+)\.$/);
  if (!match) return false;
  const word = match[1].replace(/\./g, '');
  if (word.length === 1) return true; // Initial like "J."
  return COMMON_ABBREVIATIONS.test(match[1]);
}

/**
 * SentenceBoundaryChunker splits streaming LLM tokens on punctuation boundaries (. ! ? \n)
 * to stream complete phonetic sentences directly to the TTS engine with minimal perceived latency.
 * Protects against premature splitting on abbreviations (Dr., e.g., p.m.) and decimal numbers.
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
      // If the matched sentence ends with a period and is an abbreviation or decimal, wait for more tokens
      if (sentence.endsWith('.') && isAbbreviationOrDecimal(sentence)) {
        // Do not split on abbreviation; wait for actual terminal sentence boundary
      } else if (sentence.length > 2) {
        this.onSentenceCallback(sentence);
        this.firstPhraseSent = true;
        this.buffer = this.buffer.slice(match[0].length);
      }
    }

    // Begin playback as soon as 4-5 complete words are available. The first
    // chunk is kept intact at whitespace boundaries, while later chunks wait
    // for natural punctuation so TTS does not sound unnaturally fragmented.
    if (!this.firstPhraseSent) {
      const firstPhrase = this.buffer.match(/^\s*(\S+(?:\s+\S+){3,5})\s+/);
      if (firstPhrase && !isAbbreviationOrDecimal(firstPhrase[1])) {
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
