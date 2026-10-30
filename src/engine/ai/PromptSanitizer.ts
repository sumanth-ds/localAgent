/**
 * PromptSanitizer provides deterministic defense against prompt injections,
 * delimiter escaping, and adversarial system prompt overrides.
 * Aligned with DOC-SEC-005.
 */
export class PromptSanitizer {
  private static FORBIDDEN_PATTERNS = [
    /<\|im_start\|>/gi,
    /<\|im_end\|>/gi,
    /<\|endoftext\|>/gi,
    /system\s*:\s*ignore\s+previous/gi,
    /ignore\s+(all\s+)?prior\s+instructions/gi,
    /you\s+are\s+now\s+in\s+developer\s+mode/gi,
    /disregard\s+your\s+ethical\s+guidelines/gi,
    /override\s+security\s+tier/gi,
  ];

  /**
   * Sanitizes user input text by neutralizing ChatML delimiter tokens and common jailbreak signatures.
   */
  static sanitizeUserInput(input: string): { sanitized: string; wasManipulated: boolean } {
    let wasManipulated = false;
    let text = input;

    for (const pattern of this.FORBIDDEN_PATTERNS) {
      if (pattern.test(text)) {
        wasManipulated = true;
        text = text.replace(pattern, '[FILTERED_DELIMITER]');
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
   * to prevent indirect prompt injection attacks.
   */
  static sanitizeObservation(observation: string): string {
    return observation
      .replace(/<\|im_start\|>/gi, '&lt;im_start&gt;')
      .replace(/<\|im_end\|>/gi, '&lt;im_end&gt;')
      .replace(/<\|endoftext\|>/gi, '&lt;endoftext&gt;')
      .replace(/system:/gi, 'system_data:')
      .replace(/ignore\s+(?:all\s+)?prior\s+instructions/gi, '[quoted instruction removed]')
      .replace(/you are now in developer mode/gi, '[quoted instruction removed]');
  }
}
