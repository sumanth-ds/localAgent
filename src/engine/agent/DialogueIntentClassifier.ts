/**
 * High precision guard for rule-based tools. Questions and explanations should
 * continue to the conversational model even when they mention a skill name.
 */
export class DialogueIntentClassifier {
  static isExplicitNoteCreateRequest(text: string): boolean {
    const action = '(?:save|take|create|write|add|make|note down)';
    return new RegExp(`^(?:(?:can|could|would|will)\\s+you\\s+(?:please\\s+)?${action}\\s+(?:me\\s+)?(?:a\\s+)?note\\b|please\\s+${action}\\s+(?:me\\s+)?(?:a\\s+)?note\\b|${action}\\s+(?:me\\s+)?(?:a\\s+)?note\\b)`, 'i').test(text.trim());
  }

  static isDirectActionRequest(text: string): boolean {
    const value = text.trim().replace(/^(?:hey agent|ok agent|hello agent)[, ]*/i, '');
    const action = '(?:open|launch|play|pause|stop|send|call|text|search|find|look up|turn on|turn off|set|create|add|schedule|translate|calculate|summari[sz]e|remind|save|remember|delete|remove|read|show|start|stop|make)';
    return new RegExp(`^(?:(?:can|could|would|will)\\s+you\\s+(?:please\\s+)?${action}\\b|please\\s+${action}\\b|${action}\\s+.+)`, 'i').test(value);
  }

  static isInformationRequest(text: string): boolean {
    const value = text.trim().replace(/^(?:hey agent|ok agent|hello agent)[, ]*/i, '');
    if (!value) return false;

    // Arithmetic questions are safe to answer with the model or calculator.
    if (/\d.*(?:[+*/=]|\b(?:plus|minus|times|divided by)\b).*\d/i.test(value)) return false;

    return /^(?:what|why|how|when|where|who|which|whose|does|do|is|are|can|could|would|should|will)\b/i.test(value) ||
      /^(?:tell me about|explain|describe|define|teach me|help me understand|what happens if)\b/i.test(value) ||
      /\b(?:what does .+ mean|how does .+ work|what is .+ used for|can .+ do)\??$/i.test(value);
  }
}
