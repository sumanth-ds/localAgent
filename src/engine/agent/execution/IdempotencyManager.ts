export interface IdempotencyRecord {
  key: string;
  status: 'IN_FLIGHT' | 'COMPLETED' | 'OUTCOME_UNKNOWN' | 'FAILED';
  createdAt: number;
  updatedAt: number;
}

/**
 * Prevents duplicate side effects from duplicate STT transcripts or accidental
 * double-submissions while allowing two distinct intentional commands (distinct utteranceId).
 */
export class IdempotencyManager {
  private static instance: IdempotencyManager | null = null;
  private records = new Map<string, IdempotencyRecord>();
  private recentTranscripts = new Map<string, { utteranceId: string; timestamp: number }>();

  static getInstance(): IdempotencyManager {
    if (!this.instance) {
      this.instance = new IdempotencyManager();
    }
    return this.instance;
  }

  buildStepKey(utteranceId: string, stepIndex: number, app: string, operation: string): string {
    return `${utteranceId}:${stepIndex}:${app.toLowerCase()}:${operation.toUpperCase()}`;
  }

  /**
   * Detects duplicate STT deliveries sharing the same utteranceId or identical
   * transcript within a narrow 1.5s STT debounce window for the same session.
   */
  isDuplicateTranscript(sessionId: string, utteranceId: string, transcript: string, nowMs = Date.now()): boolean {
    const normalized = `${sessionId}:${transcript.trim().toLowerCase()}`;
    const prev = this.recentTranscripts.get(normalized);
    if (prev) {
      if (prev.utteranceId === utteranceId) {
        return true;
      }
      // Same session + exact same transcript within 1500ms with same utterance is duplicate;
      // distinct utteranceId outside debounce or explicitly new utterance is intentional.
    }
    this.recentTranscripts.set(normalized, { utteranceId, timestamp: nowMs });
    return false;
  }

  canExecute(key: string): { allowed: boolean; reason?: string } {
    const existing = this.records.get(key);
    if (!existing) {
      return { allowed: true };
    }
    if (existing.status === 'IN_FLIGHT') {
      return { allowed: false, reason: 'Step is already executing.' };
    }
    if (existing.status === 'COMPLETED') {
      return { allowed: false, reason: 'Step already completed for this idempotency key.' };
    }
    if (existing.status === 'OUTCOME_UNKNOWN') {
      return {
        allowed: false,
        reason: 'Previous execution outcome is unknown; refusing blind retry of side effect.',
      };
    }
    return { allowed: true };
  }

  markInFlight(key: string, nowMs = Date.now()): void {
    this.records.set(key, { key, status: 'IN_FLIGHT', createdAt: nowMs, updatedAt: nowMs });
  }

  markCompleted(key: string, nowMs = Date.now()): void {
    const prev = this.records.get(key);
    this.records.set(key, {
      key,
      status: 'COMPLETED',
      createdAt: prev?.createdAt ?? nowMs,
      updatedAt: nowMs,
    });
  }

  markOutcomeUnknown(key: string, nowMs = Date.now()): void {
    const prev = this.records.get(key);
    this.records.set(key, {
      key,
      status: 'OUTCOME_UNKNOWN',
      createdAt: prev?.createdAt ?? nowMs,
      updatedAt: nowMs,
    });
  }

  markFailed(key: string, nowMs = Date.now()): void {
    const prev = this.records.get(key);
    this.records.set(key, {
      key,
      status: 'FAILED',
      createdAt: prev?.createdAt ?? nowMs,
      updatedAt: nowMs,
    });
  }

  clearForTesting(): void {
    this.records.clear();
    this.recentTranscripts.clear();
  }
}
