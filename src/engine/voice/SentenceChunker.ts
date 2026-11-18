const TITLES = /^(?:mr|mrs|ms|dr|prof|sr|jr|rev|gen|col|capt|lt|sgt|st)$/i;

const COMMON_ABBREVIATIONS =
  /^(?:etc|e\.g|i\.e|a\.m|p\.m|approx|govt|corp|inc|ltd|co|dept|univ|ave|rd|blvd|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|vs)$/i;

const SINGLE_LETTER_TERMINUS_PREDECESSORS =
  /\b(?:is|are|was|were|be|been|choice|option|plan|step|type|grade|vitamin|group|category|class|section|item|level|case|phase|answer)\s+[A-Za-z]\.?$/i;

export function isAbbreviationOrDecimal(candidate: string, remainder = ''): boolean {
  // Strip trailing quotes or parens from candidate for inspection
  const stripped = candidate.replace(/['"”’\)\]}]+$/, '').trim();

  // Check decimals or version numbers like "3.14" or "v1.0"
  if (/\b\d+\.[a-zA-Z0-9]*$/.test(stripped) || /\bv\d+\.[a-zA-Z0-9]*$/i.test(stripped)) {
    return true;
  }

  // Extract trailing word token before terminal period
  const match = stripped.match(/(?:^|\s|\()([A-Za-z0-9.%]+)\.$/);
  if (!match) return false;
  const rawWord = match[1];
  const cleaned = rawWord.replace(/\./g, '');

  // 1. Honorifics / Titles: always abbreviations
  if (TITLES.test(rawWord) || TITLES.test(cleaned)) {
    return true;
  }

  const nextTrimmed = remainder.trimStart();

  // 2. Single-letter tokens like "J." or "B."
  if (cleaned.length === 1 && /[A-Za-z]/.test(cleaned)) {
    // If preceded by a known single-letter terminus word (e.g. "answer is B.", "option A.")
    if (SINGLE_LETTER_TERMINUS_PREDECESSORS.test(stripped)) {
      // If followed by lowercase, it's mid-sentence (e.g. "option B is preferred")
      if (/^[a-z]/.test(nextTrimmed)) return true;
      // If remainder is empty, wait
      if (!nextTrimmed) return true;
      // Followed by uppercase -> sentence terminus!
      return false;
    }
    // Otherwise it is an author/person initial (e.g. "J.", "K.", "R.")
    return true;
  }

  // Multi-letter acronym like "U.S." or "Ph.D."
  if (/^[A-Za-z](?:\.[A-Za-z])+\.?$/i.test(rawWord)) {
    if (/^[a-z]/.test(nextTrimmed)) return true;
    if (!nextTrimmed) return true;
    return false;
  }

  // 3. General abbreviations (p.m., e.g., etc., inc., corp.)
  if (COMMON_ABBREVIATIONS.test(rawWord) || COMMON_ABBREVIATIONS.test(cleaned)) {
    // If followed by lowercase, it's definitely inside a sentence (e.g. "at 4 p.m. yesterday")
    if (/^[a-z]/.test(nextTrimmed)) {
      return true;
    }
    // If followed by a capital letter, it's a sentence boundary! (e.g. "at 4 p.m. Please come")
    if (/^[A-Z]/.test(nextTrimmed)) {
      return false;
    }
    // If remainder is empty, wait for more tokens to see next word
    if (!nextTrimmed) return true;
  }

  return false;
}

/**
 * SentenceChunker splits streaming LLM tokens on punctuation boundaries (. ! ? \n)
 * to stream complete phonetic sentences directly to the TTS engine with minimal perceived latency.
 * Protects against premature splitting on abbreviations (Dr., e.g., p.m.) and decimal numbers.
 * Supports closing quotation and parenthesis delimiters, plus natural clause-boundary early phrase emission.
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

    // 1. Scan buffer for terminal punctuation (. ! ? \n) optionally followed by closing quotes/delimiters
    // and followed by whitespace or end-of-string
    const punctRegex = /([.!?][\'"”’\)\]}]*|\n)(?:\s+|$)/g;
    let match: RegExpExecArray | null;

    while ((match = punctRegex.exec(this.buffer)) !== null) {
      const punctIndex = match.index;
      const matchPunct = match[1];
      const matchLength = match[0].length;
      const candidate = this.buffer.slice(0, punctIndex + matchPunct.length).trim();
      const remainder = this.buffer.slice(punctIndex + matchLength);

      // Check if this punctuation mark is an abbreviation or decimal
      if (candidate.includes('.') && isAbbreviationOrDecimal(candidate, remainder)) {
        // Not a true sentence terminus; continue searching the remaining buffer
        continue;
      }

      if (candidate.length > 1) {
        this.onSentenceCallback(candidate);
        this.firstPhraseSent = true;
        this.buffer = remainder;
        punctRegex.lastIndex = 0;
      }
    }

    // 2. Clause boundary early emission for Time-to-First-Audio (TTFA <= 1200ms) optimization.
    // If the first phrase hasn't been emitted yet, check for a natural clause boundary
    // (comma, semicolon, colon, em-dash) after at least 5 words, or an 8-word boundary on whitespace.
    if (!this.firstPhraseSent) {
      const clauseMatch = this.buffer.match(/^\s*(\S+(?:\s+\S+){4,})\s*([,;:\u2014])\s+/);
      if (
        clauseMatch &&
        !isAbbreviationOrDecimal(clauseMatch[1], this.buffer.slice(clauseMatch[0].length))
      ) {
        const phrase = (clauseMatch[1] + clauseMatch[2]).trim();
        this.onSentenceCallback(phrase);
        this.buffer = this.buffer.slice(clauseMatch[0].length);
        this.firstPhraseSent = true;
      } else {
        const fallbackMatch = this.buffer.match(/^\s*(\S+(?:\s+\S+){7})\s+/);
        if (
          fallbackMatch &&
          !isAbbreviationOrDecimal(fallbackMatch[1], this.buffer.slice(fallbackMatch[0].length))
        ) {
          this.onSentenceCallback(fallbackMatch[1].trim());
          this.buffer = this.buffer.slice(fallbackMatch[0].length);
          this.firstPhraseSent = true;
        }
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
