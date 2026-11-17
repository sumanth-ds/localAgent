import { PIIRedactor } from '../privacy/PIIRedactor';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

/**
 * Production Centralized Logger (AUDIT-OBS-001, AUDIT-OBS-002, AUDIT-OBS-003, AUDIT-PRIV-002).
 * Enforces zero-PII leakage into Android Logcat by redacting speech transcripts,
 * contact names, phone numbers, email addresses, credentials, and memory contents
 * from log messages and structured metadata objects.
 */
export class Logger {
  static sanitizeText(text: string): string {
    return PIIRedactor.redactText(text);
  }

  static sanitizeMetadata<T extends Record<string, unknown>>(metadata?: T): T | undefined {
    if (!metadata) return undefined;
    return PIIRedactor.sanitizeObject(metadata);
  }

  static info(tag: string, message: string, metadata?: Record<string, unknown>): void {
    if (__DEV__) {
      const sanitizedMeta = this.sanitizeMetadata(metadata);
      const meta = sanitizedMeta ? ` ${JSON.stringify(sanitizedMeta)}` : '';
      console.log(`[INFO][${tag}] ${this.sanitizeText(message)}${meta}`);
    }
  }

  static warn(tag: string, message: string, metadata?: Record<string, unknown>): void {
    if (__DEV__) {
      const sanitizedMeta = this.sanitizeMetadata(metadata);
      const meta = sanitizedMeta ? ` ${JSON.stringify(sanitizedMeta)}` : '';
      console.warn(`[WARN][${tag}] ${this.sanitizeText(message)}${meta}`);
    }
  }

  static error(tag: string, message: string, error?: unknown): void {
    let errorDetails = '';
    if (error instanceof Error) {
      const sanitizedMsg = this.sanitizeText(error.message);
      const sanitizedStack = error.stack ? `\n${this.sanitizeText(error.stack)}` : '';
      errorDetails = `${sanitizedMsg}${sanitizedStack}`;
    } else if (error && typeof error === 'object') {
      const sanitizedMeta = this.sanitizeMetadata(error as Record<string, unknown>);
      errorDetails = sanitizedMeta ? JSON.stringify(sanitizedMeta) : '';
    } else if (error !== undefined && error !== null) {
      errorDetails = this.sanitizeText(String(error));
    }
    console.error(`[ERROR][${tag}] ${this.sanitizeText(message)} ${errorDetails}`.trim());
  }

  static debug(tag: string, message: string, metadata?: Record<string, unknown>): void {
    if (__DEV__) {
      const sanitizedMeta = this.sanitizeMetadata(metadata);
      const meta = sanitizedMeta ? ` ${JSON.stringify(sanitizedMeta)}` : '';
      console.debug(`[DEBUG][${tag}] ${this.sanitizeText(message)}${meta}`);
    }
  }
}
