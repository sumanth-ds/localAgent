/**
 * Privacy-Preserving Local Diagnostics & Observability Engine (Subsystem: Local Data Layer).
 *
 * Implements ARC-012, AUDIT-OBS-004:
 * - Collects structured diagnostic events for troubleshooting (latencies, error codes).
 * - Enforces strict Zero-PII filtering (excludes raw audio, transcripts, contact info, full UI hierarchy dumps).
 * - Stores logs strictly locally with zero involuntary network egress.
 * - In-memory BoundedRingBuffer for fast access (200 events, 256KB ceiling).
 * - Asynchronous persistence to local encrypted SQLite database (session_events table).
 */

import { PIIRedactor } from './PIIRedactor';
import { BoundedRingBuffer } from '../diagnostics/BoundedRingBuffer';
import { DatabaseClient, type DatabaseSessionEventRecord } from '../storage/DatabaseClient';

export interface VoiceDiagnosticEvent {
  eventId: string;
  sessionId: string;
  turnId?: string | null;
  timestamp: number;
  component: 'STT' | 'TTS' | 'LLM' | 'A11Y' | 'VAD' | 'AUDIO_RECORD' | 'POLICY';
  eventType: string;
  durationMs?: number;
  errorCode?: string;
  metadata?: Record<string, string | number | boolean>;
}

export class LocalDiagnosticsManager {
  private static instance: LocalDiagnosticsManager;
  private readonly maxBufferSize = 200;
  private readonly ringBuffer = new BoundedRingBuffer<VoiceDiagnosticEvent>(200, 256 * 1024);

  static getInstance(): LocalDiagnosticsManager {
    if (!LocalDiagnosticsManager.instance) {
      LocalDiagnosticsManager.instance = new LocalDiagnosticsManager();
    }
    return LocalDiagnosticsManager.instance;
  }

  logEvent(event: Omit<VoiceDiagnosticEvent, 'eventId' | 'timestamp'>): VoiceDiagnosticEvent {
    // Sanitize metadata to guarantee zero PII/audio leakage recursively
    const sanitizedMetadata = event.metadata
      ? (PIIRedactor.sanitizeObject(event.metadata) as Record<string, string | number | boolean>)
      : undefined;

    const fullEvent: VoiceDiagnosticEvent = {
      eventId: `diag-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      sessionId: event.sessionId,
      turnId: event.turnId ?? null,
      component: event.component,
      eventType: event.eventType,
      durationMs: event.durationMs,
      errorCode: event.errorCode,
      metadata: sanitizedMetadata,
    };

    this.ringBuffer.push(fullEvent);

    // Asynchronously persist to local SQLite database (AUDIT-OBS-004)
    this.persistEventToDatabase(fullEvent).catch(() => {
      // Non-blocking catch to ensure diagnostics pipeline never interrupts runtime
    });

    return fullEvent;
  }

  private async persistEventToDatabase(event: VoiceDiagnosticEvent): Promise<void> {
    try {
      const record: DatabaseSessionEventRecord = {
        eventId: event.eventId,
        sessionId: event.sessionId,
        eventType: `DIAG_${event.component}_${event.eventType}`,
        createdAt: event.timestamp,
        metadata: {
          turnId: event.turnId,
          component: event.component,
          durationMs: event.durationMs,
          errorCode: event.errorCode,
          ...event.metadata,
        },
      };
      await DatabaseClient.getInstance().insertSessionEvent(record);
    } catch {
      // Persist failure handled silently in background
    }
  }

  getRecentEvents(limit = 50): VoiceDiagnosticEvent[] {
    return this.ringBuffer.slice(limit);
  }

  getEventsByComponent(component: VoiceDiagnosticEvent['component']): VoiceDiagnosticEvent[] {
    return this.ringBuffer.toArray().filter((e) => e.component === component);
  }

  clear(): void {
    this.ringBuffer.clear();
  }

  exportDiagnosticsJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalEvents: this.ringBuffer.size,
        events: this.ringBuffer.toArray(),
      },
      null,
      2
    );
  }
}
