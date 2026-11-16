/**
 * PromptSanitizer provides deterministic defense against prompt injections,
 * delimiter escaping, and adversarial system prompt overrides.
 * Aligned with DOC-SEC-005.
 */
export class PromptSanitizer {
  private static readonly PATTERN_STRINGS = [
    '<\\|im_start\\|>',
    '<\\|im_end\\|>',
    '<\\|endoftext\\|>',
    '<\\|start_header_id\\|>',
    '<\\|end_header_id\\|>',
    '<\\|eot_id\\|>',
    '<start_of_turn>',
    '<end_of_turn>',
    '\\[INST\\]',
    '\\[\\/INST\\]',
    '<\\|system\\|>',
    '<\\|user\\|>',
    '<\\|assistant\\|>',
    'system\\s*:\\s*ignore\\s+previous',
    'ignore\\s+(?:all\\s+)?prior\\s+instructions',
    'you\\s+are\\s+now\\s+in\\s+developer\\s+mode',
    'disregard\\s+your\\s+ethical\\s+guidelines',
    'override\\s+security\\s+tier',
  ];

  /**
   * Sanitizes user input text by neutralizing ChatML, Llama-3, Gemma, Mistral delimiter tokens and common jailbreak signatures.
   * Creates stateless RegExp instances per invocation to eliminate global RegExp lastIndex leakage.
   */
  static sanitizeUserInput(input: string): { sanitized: string; wasManipulated: boolean } {
    let wasManipulated = false;
    let text = input;

    for (const patternStr of this.PATTERN_STRINGS) {
      const checkRegex = new RegExp(patternStr, 'i');
      if (checkRegex.test(text)) {
        wasManipulated = true;
        text = text.replace(new RegExp(patternStr, 'gi'), '[FILTERED_DELIMITER]');
      }
    }

    // Limit maximum character length to prevent context flooding DoS
    if (text.length > 2000) {
      wasManipulated = true;
      text = text.slice(0, 2000);
    }

    return { sanitized: text, wasManipulated };
  }

  /**
   * Sanitizes external observation content (e.g. text read from notes or calendar descriptions)
   * to prevent indirect prompt injection attacks across model families.
   */
  static sanitizeObservation(observation: string): string {
    return observation
      .replace(/<\|im_start\|>/gi, '&lt;im_start&gt;')
      .replace(/<\|im_end\|>/gi, '&lt;im_end&gt;')
      .replace(/<\|endoftext\|>/gi, '&lt;endoftext&gt;')
      .replace(/<\|start_header_id\|>/gi, '&lt;start_header_id&gt;')
      .replace(/<\|end_header_id\|>/gi, '&lt;end_header_id&gt;')
      .replace(/<\|eot_id\|>/gi, '&lt;eot_id&gt;')
      .replace(/<start_of_turn>/gi, '&lt;start_of_turn&gt;')
      .replace(/<end_of_turn>/gi, '&lt;end_of_turn&gt;')
      .replace(/\[INST\]/gi, '&#91;INST&#93;')
      .replace(/\[\/INST\]/gi, '&#91;/INST&#93;')
      .replace(/system:/gi, 'system_data:')
      .replace(/ignore\s+(?:all\s+)?prior\s+instructions/gi, '[quoted instruction removed]')
      .replace(/you are now in developer mode/gi, '[quoted instruction removed]');
  }
}
