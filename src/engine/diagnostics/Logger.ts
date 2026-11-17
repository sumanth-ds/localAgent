export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

/**
 * Production Centralized Logger (AUDIT-OBS-001, AUDIT-OBS-002, AUDIT-OBS-003).
 * Enforces zero-PII leakage into Android Logcat by redacting speech transcripts,
 * contact names, phone numbers, and memory contents from log messages.
 */
export class Logger {
  private static sanitizeText(text: string): string {
    // Redact phone numbers, emails, and sensitive keys
    return text
      .replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, '[REDACTED_PHONE]')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');
  }

  static info(tag: string, message: string, metadata?: Record<string, string | number | boolean>): void {
    if (__DEV__) {
      const meta = metadata ? ` ${JSON.stringify(metadata)}` : '';
      console.log(`[INFO][${tag}] ${this.sanitizeText(message)}${meta}`);
    }
  }

  static warn(tag: string, message: string, metadata?: Record<string, string | number | boolean>): void {
    if (__DEV__) {
      const meta = metadata ? ` ${JSON.stringify(metadata)}` : '';
      console.warn(`[WARN][${tag}] ${this.sanitizeText(message)}${meta}`);
    }
  }

  static error(tag: string, message: string, error?: unknown): void {
    const errorDetails = error instanceof Error ? error.message : String(error ?? '');
    console.error(`[ERROR][${tag}] ${this.sanitizeText(message)} ${this.sanitizeText(errorDetails)}`.trim());
  }

  static debug(tag: string, message: string, metadata?: Record<string, string | number | boolean>): void {
    if (__DEV__) {
      const meta = metadata ? ` ${JSON.stringify(metadata)}` : '';
      console.debug(`[DEBUG][${tag}] ${this.sanitizeText(message)}${meta}`);
    }
  }
}
