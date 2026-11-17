/**
 * Privacy-Preserving Local Diagnostics & Observability Engine (Subsystem: Local Data Layer).
 *
 * Implements ARC-012:
 * - Collects structured diagnostic events for troubleshooting (latencies, error codes).
 * - Enforces strict Zero-PII filtering (excludes raw audio, transcripts, contact info, full UI hierarchy dumps).
 * - Stores logs strictly locally with zero involuntary network egress.
 */

import { PIIRedactor } from './PIIRedactor';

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
  private eventBuffer: VoiceDiagnosticEvent[] = [];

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

    this.eventBuffer.push(fullEvent);
    if (this.eventBuffer.length > this.maxBufferSize) {
      this.eventBuffer.shift();
    }

    return fullEvent;
  }

  getRecentEvents(limit = 50): VoiceDiagnosticEvent[] {
    return this.eventBuffer.slice(-limit);
  }

  getEventsByComponent(component: VoiceDiagnosticEvent['component']): VoiceDiagnosticEvent[] {
    return this.eventBuffer.filter((e) => e.component === component);
  }

  clear(): void {
    this.eventBuffer = [];
  }
}
