/**
 * Turn Coordinator & Cancellation Propagation Engine (Subsystem 2 & 4).
 *
 * Implements ARC-008:
 * - Assigns unique turnId to every conversational utterance.
 * - Propagates cancellation across STT, LLM streaming, tool execution, and TTS.
 * - Rejects late or stale asynchronous results from previously cancelled turns.
 */

import { Logger } from '../diagnostics/Logger';

export interface VoiceTurnContext {
  sessionId: string;
  turnId: string;
  parentTurnId?: string | null;
  cancelled: boolean;
  createdAt: number;
}

export class TurnCoordinator {
  private static instance: TurnCoordinator;
  private activeTurn: VoiceTurnContext | null = null;
  private turnCounter = 0;

  static getInstance(): TurnCoordinator {
    if (!TurnCoordinator.instance) {
      TurnCoordinator.instance = new TurnCoordinator();
    }
    return TurnCoordinator.instance;
  }

  startNewTurn(sessionId: string): VoiceTurnContext {
    // If a previous turn was still active, cancel it immediately
    if (this.activeTurn && !this.activeTurn.cancelled) {
      this.cancelCurrentTurn('Superseded by new utterance');
    }

    this.turnCounter++;
    const turnId = `turn-${Date.now()}-${this.turnCounter}`;
    const context: VoiceTurnContext = {
      sessionId,
      turnId,
      parentTurnId: this.activeTurn?.turnId ?? null,
      cancelled: false,
      createdAt: Date.now(),
    };

    this.activeTurn = context;
    return context;
  }

  getActiveTurn(): VoiceTurnContext | null {
    return this.activeTurn;
  }

  isTurnActive(turnId: string): boolean {
    return this.activeTurn !== null &&
           this.activeTurn.turnId === turnId &&
           !this.activeTurn.cancelled;
  }

  cancelCurrentTurn(reason = 'User interruption'): boolean {
    if (!this.activeTurn || this.activeTurn.cancelled) {
      return false;
    }
    this.activeTurn.cancelled = true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { TurnCoordinator: CognitiveTurnCoordinator } = require('../orchestrator/TurnCoordinator');
      CognitiveTurnCoordinator.getInstance().cancelCurrentTurn(reason);
    } catch (e) {
      Logger.debug('VoiceTurnCoordinator', 'CognitiveTurnCoordinator cancellation sync skipped', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
    return true;
  }

  validateAsyncResult(turnId: string): boolean {
    if (!this.isTurnActive(turnId)) {
      // Result arrived for a stale, superseded, or cancelled turn; safely reject
      return false;
    }
    return true;
  }

  clear(): void {
    if (this.activeTurn) {
      this.activeTurn.cancelled = true;
    }
    this.activeTurn = null;
  }
}
