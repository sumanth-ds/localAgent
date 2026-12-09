export type ThinkingFormat = 'gemma4' | 'qwen3' | 'auto';

export interface ParsedThinkingResponse {
  thought: string;
  answer: string;
  isThinkingInProgress: boolean;
  format: 'gemma4' | 'qwen3' | 'none';
}

const GEMMA4_OPEN = '<|channel>thought';
const GEMMA4_CLOSE = '<channel|>';
const QWEN_OPEN = '<think>';
const QWEN_CLOSE = '</think>';

const ALL_TAGS = [GEMMA4_OPEN, GEMMA4_CLOSE, QWEN_OPEN, QWEN_CLOSE] as const;

/**
 * Detects if `text` ends with a strict prefix of any known thinking tag so
 * streaming UIs do not flash partial tag fragments like `<|chan` or `<thi`.
 */
function trimTrailingPartialTag(text: string): string {
  const maxTagLength = Math.max(...ALL_TAGS.map((t) => t.length));
  const tailStart = Math.max(0, text.length - maxTagLength + 1);
  const tail = text.slice(tailStart);

  for (let i = 0; i < tail.length; i += 1) {
    const suffix = tail.slice(i);
    if (ALL_TAGS.some((tag) => tag.startsWith(suffix) && suffix.length < tag.length)) {
      return text.slice(0, tailStart + i);
    }
  }
  return text;
}

function parseWithDelimiters(
  raw: string,
  openTag: string,
  closeTag: string,
  format: 'gemma4' | 'qwen3',
  isStreaming: boolean
): ParsedThinkingResponse | null {
  const openIdx = raw.indexOf(openTag);
  if (openIdx === -1) {
    return null;
  }

  const thoughtStart = openIdx + openTag.length;
  const closeIdx = raw.indexOf(closeTag, thoughtStart);

  if (closeIdx === -1) {
    // Unclosed block: still streaming or cancelled mid-thought
    const rawThought = raw.slice(thoughtStart);
    const cleanedThought = isStreaming ? trimTrailingPartialTag(rawThought) : rawThought;
    const prefixAnswer = raw.slice(0, openIdx).trim();
    return {
      thought: cleanedThought.trim(),
      answer: prefixAnswer,
      isThinkingInProgress: isStreaming,
      format,
    };
  }

  const thought = raw.slice(thoughtStart, closeIdx).trim();
  const before = raw.slice(0, openIdx);
  const after = raw.slice(closeIdx + closeTag.length);
  const combinedAnswer = `${before}${after}`;
  const answer = (isStreaming ? trimTrailingPartialTag(combinedAnswer) : combinedAnswer).trim();

  return {
    thought,
    answer,
    isThinkingInProgress: false,
    format,
  };
}

/**
 * Parses model reasoning traces for Gemma 4 (`<|channel>thought ... <channel|>`)
 * and Qwen 3 (`<think> ... </think>`), safely handling split tags and unclosed blocks.
 */
export function parseThinkingResponse(
  rawText: string,
  options: { format?: ThinkingFormat; isStreaming?: boolean } = {}
): ParsedThinkingResponse {
  const format = options.format ?? 'auto';
  const isStreaming = Boolean(options.isStreaming);
  const input = rawText || '';

  if (format === 'gemma4' || format === 'auto') {
    const gemma = parseWithDelimiters(input, GEMMA4_OPEN, GEMMA4_CLOSE, 'gemma4', isStreaming);
    if (gemma) return gemma;
  }

  if (format === 'qwen3' || format === 'auto') {
    const qwen = parseWithDelimiters(input, QWEN_OPEN, QWEN_CLOSE, 'qwen3', isStreaming);
    if (qwen) return qwen;
  }

  const safeAnswer = isStreaming ? trimTrailingPartialTag(input) : input;
  return {
    thought: '',
    answer: safeAnswer.trim(),
    isThinkingInProgress: false,
    format: 'none',
  };
}

/**
 * Strips thinking blocks from prior turns when assembling multi-turn prompt history.
 * Gemma 4 expects prior-turn thoughts removed unless preserving intra-turn tool thoughts.
 */
export function stripThinkingForHistory(
  rawText: string,
  options: { preserveIntraTurnToolThoughts?: boolean } = {}
): string {
  if (options.preserveIntraTurnToolThoughts) {
    return rawText;
  }
  return parseThinkingResponse(rawText, { format: 'auto', isStreaming: false }).answer;
}

/**
 * Ensures internal reasoning traces are never spoken aloud by TTS.
 */
export function stripThinkingForSpeech(rawText: string): string {
  return parseThinkingResponse(rawText, { format: 'auto', isStreaming: false }).answer;
}
