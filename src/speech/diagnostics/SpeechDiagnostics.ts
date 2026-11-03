/**
 * @file SpeechDiagnostics.ts
 * @description Structured diagnostic logging, latency measurements, and session analytics.
 */

import type { SpeechEngineId } from '../contracts/SpeechResult';
import type { SpeechErrorCode } from '../contracts/SpeechError';
import type { SpeechSessionMetrics } from './SpeechMetrics';
import { computeRTF } from './SpeechMetrics';

export class SpeechDiagnostics {
  private static instance: SpeechDiagnostics | null = null;
  private sessions: SpeechSessionMetrics[] = [];
  private activeTimestamps = new Map<
    string,
    {
      startedAt: number;
      initializedAt?: number;
      firstPartialAt?: number;
      stopListeningAt?: number;
      finalResultAt?: number;
    }
  >();

  static getInstance(): SpeechDiagnostics {
    if (!this.instance) {
      this.instance = new SpeechDiagnostics();
    }
    return this.instance;
  }

  /**
   * Records the start of a recognition session.
   */
  startSession(
    sessionId: string,
    engineId: SpeechEngineId,
    language: string,
    modelId?: string
  ): void {
    const now = Date.now();
    this.activeTimestamps.set(sessionId, { startedAt: now });

    const session: SpeechSessionMetrics = {
      sessionId,
      engineId,
      language,
      modelId,
      initializationMs: 0,
      startedAt: now,
    };
    this.sessions.unshift(session);

    // Keep bounded history (last 100 sessions)
    if (this.sessions.length > 100) {
      this.sessions.pop();
    }
  }

  /**
   * Marks that the engine finished initializing and entered the LISTENING state.
   */
  markInitialized(sessionId: string): void {
    const ts = this.activeTimestamps.get(sessionId);
    if (!ts) return;
    ts.initializedAt = Date.now();
    const session = this.getSessionMetrics(sessionId);
    if (session) {
      session.initializationMs = ts.initializedAt - ts.startedAt;
    }
  }

  /**
   * Marks receipt of the first partial interim transcript.
   */
  markFirstPartial(sessionId: string): void {
    const ts = this.activeTimestamps.get(sessionId);
    if (!ts || ts.firstPartialAt) return;
    ts.firstPartialAt = Date.now();
    const session = this.getSessionMetrics(sessionId);
    if (session) {
      session.timeToFirstPartialMs = ts.firstPartialAt - ts.startedAt;
    }
  }

  /**
   * Marks the timestamp when user finished speaking / stopListening was called.
   */
  markStopListening(sessionId: string): void {
    const ts = this.activeTimestamps.get(sessionId);
    if (ts) {
      ts.stopListeningAt = Date.now();
    }
  }

  /**
   * Marks arrival of the final transcript.
   */
  markFinalResult(sessionId: string): void {
    const ts = this.activeTimestamps.get(sessionId);
    if (!ts) return;
    ts.finalResultAt = Date.now();
    const session = this.getSessionMetrics(sessionId);
    if (session) {
      if (ts.stopListeningAt) {
        session.finalizationLatencyMs = ts.finalResultAt - ts.stopListeningAt;
      }
      const totalAudioTime = ts.finalResultAt - (ts.initializedAt ?? ts.startedAt);
      session.audioDurationMs = totalAudioTime;
      session.processingTimeMs = ts.finalResultAt - ts.startedAt;
      session.rtf = computeRTF(session.processingTimeMs, session.audioDurationMs);
    }
  }

  /**
   * Records an error that occurred during the session.
   */
  markError(sessionId: string, code: SpeechErrorCode): void {
    const session = this.getSessionMetrics(sessionId);
    if (session) {
      session.errorCode = code;
    }
  }

  /**
   * Ends session tracking.
   */
  endSession(sessionId: string): SpeechSessionMetrics | undefined {
    const session = this.getSessionMetrics(sessionId);
    if (session) {
      session.endedAt = Date.now();
    }
    this.activeTimestamps.delete(sessionId);
    return session;
  }

  /**
   * Retrieves recorded metrics for a specific session.
   */
  getSessionMetrics(sessionId: string): SpeechSessionMetrics | undefined {
    return this.sessions.find((s) => s.sessionId === sessionId);
  }

  /**
   * Retrieves the most recent N sessions.
   */
  getRecentSessions(limit: number = 20): SpeechSessionMetrics[] {
    return this.sessions.slice(0, limit);
  }

  /**
   * Exports session diagnostic reports as a formatted JSON string.
   */
  exportReport(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalSessions: this.sessions.length,
        sessions: this.sessions,
      },
      null,
      2
    );
  }
}
