export class CompoundActionChainer {
  /**
   * Detects if an utterance contains multiple chained actions.
   * e.g. "Open WhatsApp and tap search", "Go home then open Camera", "Open Settings and click Wi-Fi"
   */
  public static isCompoundCommand(utterance: string): boolean {
    const cleaned = utterance.trim().toLowerCase();
    return /\b(?:and\s+then|then|and(?=\s+(?:tap|click|press|open|launch|start|scroll|swipe|type|go)))\b/i.test(cleaned);
  }

  /**
   * Splits a compound utterance into sequential sub-commands.
   */
  public static splitCompoundCommands(utterance: string): string[] {
    const raw = utterance.trim();
    const parts = raw.split(/\s+(?:and\s+then|then|and(?=\s+(?:tap|click|press|open|launch|start|scroll|swipe|type|go)))\s+/i);
    return parts.map((p) => p.trim()).filter((p) => p.length > 0);
  }
}
