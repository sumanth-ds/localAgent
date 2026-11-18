import { PIIRedactor } from '../privacy/PIIRedactor';
import { BoundedRingBuffer } from './BoundedRingBuffer';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  id: string;
  timestamp: number;
  level: LogLevel;
  tag: string;
  message: string;
  metadata?: Record<string, unknown>;
  errorDetails?: string;
}

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
};

/**
 * Production Centralized Logger (AUDIT-OBS-001, AUDIT-OBS-002, AUDIT-OBS-003, AUDIT-PRIV-002).
 * Enforces zero-PII leakage into Android Logcat by redacting speech transcripts,
 * contact names, phone numbers, email addresses, credentials, and memory contents
 * from log messages and structured metadata objects.
 *
 * Implements:
 * - Strict log-level filtering (DEBUG, INFO, WARN, ERROR).
 * - Bounded in-memory ring buffer with strict memory ceiling (500 logs / 256KB).
 * - Pub/Sub subscription mechanism for UI diagnostics and telemetry monitors.
 * - Local zero-egress JSON export for on-device troubleshooting.
 */
export class Logger {
  private static minLogLevel: LogLevel = (
    typeof __DEV__ !== 'undefined'
      ? Boolean(__DEV__)
      : typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production'
  )
    ? 'DEBUG'
    : 'INFO';

  // 500 entries, 256KB maximum memory footprint (AGENTS.md RAM ceiling rule)
  private static readonly ringBuffer = new BoundedRingBuffer<LogEntry>(500, 256 * 1024);
  private static readonly listeners = new Set<(entry: LogEntry) => void>();

  static setLevel(level: LogLevel): void {
    this.minLogLevel = level;
  }

  static getLevel(): LogLevel {
    return this.minLogLevel;
  }

  static shouldLog(level: LogLevel): boolean {
    return LOG_LEVEL_PRIORITY[level] >= LOG_LEVEL_PRIORITY[this.minLogLevel];
  }

  static subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  static sanitizeText(text: string): string {
    return PIIRedactor.redactText(text);
  }

  static sanitizeMetadata<T extends Record<string, unknown>>(metadata?: T): T | undefined {
    if (!metadata) return undefined;
    return PIIRedactor.sanitizeObject(metadata);
  }

  private static recordEntry(
    level: LogLevel,
    tag: string,
    message: string,
    metadata?: Record<string, unknown>,
    errorDetails?: string
  ): LogEntry {
    const entry: LogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      level,
      tag: this.sanitizeText(tag),
      message: this.sanitizeText(message),
      metadata: this.sanitizeMetadata(metadata),
      errorDetails: errorDetails ? this.sanitizeText(errorDetails) : undefined,
    };

    this.ringBuffer.push(entry);

    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // Listener error ignored to safeguard logging pipeline
      }
    }

    return entry;
  }

  static debug(tag: string, message: string, metadata?: Record<string, unknown>): LogEntry | null {
    if (!this.shouldLog('DEBUG')) {
      return null;
    }

    const entry = this.recordEntry('DEBUG', tag, message, metadata);
    const meta = entry.metadata ? ` ${JSON.stringify(entry.metadata)}` : '';
    console.debug(`[DEBUG][${entry.tag}] ${entry.message}${meta}`);
    return entry;
  }

  static info(tag: string, message: string, metadata?: Record<string, unknown>): LogEntry | null {
    if (!this.shouldLog('INFO')) {
      return null;
    }

    const entry = this.recordEntry('INFO', tag, message, metadata);
    const meta = entry.metadata ? ` ${JSON.stringify(entry.metadata)}` : '';
    console.log(`[INFO][${entry.tag}] ${entry.message}${meta}`);
    return entry;
  }

  static warn(tag: string, message: string, metadata?: Record<string, unknown>): LogEntry | null {
    if (!this.shouldLog('WARN')) {
      return null;
    }

    const entry = this.recordEntry('WARN', tag, message, metadata);
    const meta = entry.metadata ? ` ${JSON.stringify(entry.metadata)}` : '';
    console.warn(`[WARN][${entry.tag}] ${entry.message}${meta}`);
    return entry;
  }

  static error(
    tag: string,
    message: string,
    error?: unknown,
    metadata?: Record<string, unknown>
  ): LogEntry | null {
    if (!this.shouldLog('ERROR')) {
      return null;
    }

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

    const entry = this.recordEntry('ERROR', tag, message, metadata, errorDetails);
    console.error(`[ERROR][${entry.tag}] ${entry.message} ${entry.errorDetails || ''}`.trim());
    return entry;
  }

  static getRecentLogs(limit = 100, minLevel?: LogLevel): LogEntry[] {
    const entries = this.ringBuffer.toArray();
    const filtered = minLevel
      ? entries.filter((e) => LOG_LEVEL_PRIORITY[e.level] >= LOG_LEVEL_PRIORITY[minLevel])
      : entries;
    return filtered.slice(-limit);
  }

  static clearLogs(): void {
    this.ringBuffer.clear();
  }

  static exportLogsJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalLogs: this.ringBuffer.size,
        minLogLevel: this.minLogLevel,
        logs: this.ringBuffer.toArray(),
      },
      null,
      2
    );
  }
}
