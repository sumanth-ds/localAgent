/**
 * @file TurnCoordinator.ts
 * @description Centralized coordinator for managing active LLM inference turns,
 * multi-orchestrator cancellation propagation, and avoiding concurrency thrashing (AUDIT-CONC-004).
 *
 * Guarantees that at most ONE cognitive turn executes across all callers (Voice, Chat,
 * System Overlay, Health Check) at any point in time. Preempts stale turns on new input.
 */

import { Logger } from '../diagnostics/Logger';

export type TurnSource = 'voice' | 'chat' | 'overlay' | 'health_check' | 'system';

export interface TurnHandle {
  turnId: number;
  source: TurnSource;
  signal: AbortSignal;
}

export type TurnCancellationListener = (turnId: number, source: TurnSource, reason: string) => void;

export class TurnCoordinator {
  private static instance: TurnCoordinator | null = null;
  private currentTurnId = 0;
  private activeController: AbortController | null = null;
  private activeSource: TurnSource | null = null;
  private cancellationListeners = new Set<TurnCancellationListener>();
  private isCancelling = false;

  static getInstance(): TurnCoordinator {
    if (!this.instance) {
      this.instance = new TurnCoordinator();
    }
    return this.instance;
  }

  /**
   * Begins a new cognitive turn for the given source.
   * If a previous turn is currently in-flight, it is immediately aborted.
   */
  beginTurn(source: TurnSource, reason?: string): TurnHandle {
    if (this.activeController && !this.activeController.signal.aborted) {
      const cancelReason = reason || `Pre-empted by new ${source} turn`;
      Logger.debug('TurnCoordinator', 'Pre-empting in-flight turn', {
        activeTurnId: this.currentTurnId,
        activeSource: this.activeSource ?? 'none',
        newSource: source,
        reason: cancelReason,
      });
      this.cancelCurrentTurn(cancelReason);
    }

    this.currentTurnId += 1;
    this.activeSource = source;
    this.activeController = new AbortController();

    return {
      turnId: this.currentTurnId,
      source,
      signal: this.activeController.signal,
    };
  }

  /**
   * Cancels the currently active turn, firing all registered cancellation listeners.
   */
  cancelCurrentTurn(reason = 'Turn cancelled'): void {
    if (this.activeController && !this.activeController.signal.aborted) {
      const turnId = this.currentTurnId;
      const source = this.activeSource || 'voice';
      Logger.info('TurnCoordinator', 'Cancelling active turn', { turnId, source, reason });
      this.activeController.abort(reason);
      const listenersSnapshot = Array.from(this.cancellationListeners);
      listenersSnapshot.forEach((listener) => {
        try {
          listener(turnId, source, reason);
        } catch (e) {
          Logger.warn('TurnCoordinator', 'Error in turn cancellation listener', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      });
      if (!this.isCancelling) {
        this.isCancelling = true;
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const { TurnCoordinator: VoiceTurnCoordinator } = require('../voice/TurnCoordinator');
          VoiceTurnCoordinator.getInstance().cancelCurrentTurn(reason);
        } catch (e) {
          Logger.debug('CognitiveTurnCoordinator', 'VoiceTurnCoordinator cancellation sync skipped', {
            error: e instanceof Error ? e.message : String(e),
          });
        } finally {
          this.isCancelling = false;
        }
      }
    }
    this.activeController = null;
    this.activeSource = null;
  }

  getActiveTurnId(): number | null {
    if (this.activeController !== null && !this.activeController.signal.aborted) {
      return this.currentTurnId;
    }
    return null;
  }

  /**
   * Subscribes to turn cancellation events.
   */
  onTurnCancelled(listener: TurnCancellationListener): () => void {
    this.cancellationListeners.add(listener);
    return () => this.cancellationListeners.delete(listener);
  }

  /**
   * Concludes a turn once generation/execution is complete.
   */
  endTurn(turnId: number): void {
    if (this.currentTurnId === turnId) {
      this.activeController = null;
      this.activeSource = null;
    }
  }

  /**
   * Returns whether a given turn ID is currently active and not aborted.
   */
  isTurnActive(turnId: number): boolean {
    return (
      this.currentTurnId === turnId &&
      this.activeController !== null &&
      !this.activeController.signal.aborted
    );
  }

  getActiveSource(): TurnSource | null {
    return this.activeSource;
  }

  getActiveSignal(): AbortSignal | null {
    return this.activeController?.signal || null;
  }

  getActiveController(): AbortController | null {
    return this.activeController;
  }

  getCurrentTurnId(): number {
    return this.currentTurnId;
  }

  reset(): void {
    this.cancelCurrentTurn('TurnCoordinator reset');
    this.currentTurnId = 0;
  }
}
