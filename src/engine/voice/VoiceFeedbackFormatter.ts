export class VoiceFeedbackFormatter {
  /**
   * Concise voice feedback generator for device and UI automation actions.
   * Ensures short, natural auditory cues without verbose boilerplate.
   */
  public static formatFeedback(
    type: 'launching' | 'completed' | 'missing_app' | 'missing_target' | 'security_limit' | 'generic',
    target?: string
  ): string {
    switch (type) {
      case 'launching':
        return `Opening ${target || 'app'}.`;
      case 'completed':
        return 'Done.';
      case 'missing_app':
        return `${target || 'App'} isn't installed.`;
      case 'missing_target':
        return `Couldn't find ${target || 'target'}.`;
      case 'security_limit':
        return 'Android prevents me from closing that app.';
      case 'generic':
      default:
        return target || 'Done.';
    }
  }
}
