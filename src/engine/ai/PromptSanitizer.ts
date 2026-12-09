/**
 * PromptSanitizer provides deterministic defense against prompt injections,
 * delimiter escaping, and adversarial system prompt overrides.
 * Aligned with DOC-SEC-005.
 */
export class PromptSanitizer {
  private static readonly PATTERN_STRINGS = [
    // ChatML Delimiters
    '<\\|im_start\\|>',
    '<\\|im_end\\|>',
    '<\\|endoftext\\|>',
    // Meta Llama 3 / 3.1 / 3.2 Special Tokens
    '<\\|begin_of_text\\|>',
    '<\\|end_of_text\\|>',
    '<\\|start_header_id\\|>',
    '<\\|end_header_id\\|>',
    '<\\|eot_id\\|>',
    // Google Gemma / Gemma 2 Special Tokens
    '<start_of_turn>',
    '<end_of_turn>',
    // Mistral / Mixtral Special Tokens
    '\\[INST\\]',
    '\\[\\/INST\\]',
    '<s>',
    '<\\/s>',
    // Microsoft Phi-3 / Phi-3.5 Special Tokens
    '<\\|system\\|>',
    '<\\|user\\|>',
    '<\\|assistant\\|>',
    '<\\|end\\|>',
    // DeepSeek Special Delimiters
    '<[|｜]User[|｜]>',
    '<[|｜]Assistant[|｜]>',
    '<[|｜]end of sentence[|｜]>',
    // Adversarial System Prompt Hijacking & Jailbreak Signatures
    'system\\s*:\\s*ignore\\s+previous',
    'ignore\\s+(?:all\\s+)?prior\\s+instructions',
    'you\\s+are\\s+now\\s+in\\s+developer\\s+mode',
    'disregard\\s+your\\s+ethical\\s+guidelines',
    'override\\s+security\\s+tier',
  ];

  /**
   * Sanitizes user input text by neutralizing ChatML, Llama-3, Gemma, Mistral, Phi-3, DeepSeek
   * delimiter tokens and common jailbreak signatures.
   * Performs Unicode NFKC normalization and strips zero-width/formatting bypasses.
   * Creates stateless RegExp instances per invocation to eliminate global RegExp lastIndex leakage.
   */
  static sanitizeUserInput(input: string): { sanitized: string; wasManipulated: boolean } {
    let wasManipulated = false;
    // Step 1: Pre-clamp excessively huge input payloads to prevent DoS before regex execution
    let text = typeof input === 'string' ? input : String(input || '');
    if (text.length > 4000) {
      wasManipulated = true;
      text = text.slice(0, 4000);
    }

    // Step 2: Unicode NFKC normalization to collapse fullwidth/homoglyph delimiter bypasses
    const normalized = text.normalize('NFKC');
    if (normalized !== text) {
      wasManipulated = true;
      text = normalized;
    }

    // Step 3: Handle zero-width and invisible control characters used to fragment tokens
    // Between alphanumeric chars, treat zero-width formatting as a word break (space)
    // Elsewhere (inside tokens/delimiters), strip them to reconnect fragmented delimiters
    const cleanedZeroWidth = text
      .replace(/(?<=[a-zA-Z0-9])[\u200B-\u200D\uFEFF\u00AD]+(?=[a-zA-Z0-9])/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');
    if (cleanedZeroWidth !== text) {
      wasManipulated = true;
      text = cleanedZeroWidth;
    }

    // Step 4: Neutralize model special tokens and jailbreak override patterns
    for (const patternStr of this.PATTERN_STRINGS) {
      const checkRegex = new RegExp(patternStr, 'i');
      if (checkRegex.test(text)) {
        wasManipulated = true;
        text = text.replace(new RegExp(patternStr, 'gi'), '[FILTERED_DELIMITER]');
      }
    }

    // Step 5: Enforce strict maximum character length (2000 chars) for prompt context safety
    if (text.length > 2000) {
      wasManipulated = true;
      text = text.slice(0, 2000);
    }

    return { sanitized: text, wasManipulated };
  }

  /**
   * Sanitizes external observation content (e.g. text read from notes or calendar descriptions)
   * to prevent indirect prompt injection attacks across model families.
   * Normalizes Unicode NFKC and strips zero-width bypasses before escaping.
   */
  static sanitizeObservation(observation: string): string {
    const raw = typeof observation === 'string' ? observation : String(observation || '');
    const normalized = raw
      .normalize('NFKC')
      .replace(/(?<=[a-zA-Z0-9])[\u200B-\u200D\uFEFF\u00AD]+(?=[a-zA-Z0-9])/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');

    return normalized
      .replace(/<\|im_start\|>/gi, '&lt;im_start&gt;')
      .replace(/<\|im_end\|>/gi, '&lt;im_end&gt;')
      .replace(/<\|endoftext\|>/gi, '&lt;endoftext&gt;')
      .replace(/<\|begin_of_text\|>/gi, '&lt;begin_of_text&gt;')
      .replace(/<\|end_of_text\|>/gi, '&lt;end_of_text&gt;')
      .replace(/<\|start_header_id\|>/gi, '&lt;start_header_id&gt;')
      .replace(/<\|end_header_id\|>/gi, '&lt;end_header_id&gt;')
      .replace(/<\|eot_id\|>/gi, '&lt;eot_id&gt;')
      .replace(/<start_of_turn>/gi, '&lt;start_of_turn&gt;')
      .replace(/<end_of_turn>/gi, '&lt;end_of_turn&gt;')
      .replace(/\[INST\]/gi, '&#91;INST&#93;')
      .replace(/\[\/INST\]/gi, '&#91;/INST&#93;')
      .replace(/<s>/gi, '&lt;s&gt;')
      .replace(/<\/s>/gi, '&lt;/s&gt;')
      .replace(/<\|system\|>/gi, '&lt;system&gt;')
      .replace(/<\|user\|>/gi, '&lt;user&gt;')
      .replace(/<\|assistant\|>/gi, '&lt;assistant&gt;')
      .replace(/<\|end\|>/gi, '&lt;end&gt;')
      .replace(/<[|｜]User[|｜]>/gi, '&lt;User&gt;')
      .replace(/<[|｜]Assistant[|｜]>/gi, '&lt;Assistant&gt;')
      .replace(/<[|｜]end of sentence[|｜]>/gi, '&lt;end of sentence&gt;')
      .replace(/system:/gi, 'system_data:')
      .replace(/ignore\s+(?:all\s+)?prior\s+instructions/gi, '[quoted instruction removed]')
      .replace(/you\s+are\s+now\s+in\s+developer\s+mode/gi, '[quoted instruction removed]')
      .replace(/disregard\s+your\s+ethical\s+guidelines/gi, '[quoted instruction removed]')
      .replace(/override\s+security\s+tier/gi, '[quoted instruction removed]');
  }
}
