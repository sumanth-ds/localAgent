/**
 * @file ResponseController.ts
 * @description Modular controller for managing assistant response generation lifecycle,
 * unique turn tokens, cancellation propagation, and discarding stale/late-arriving responses.
 */

import { Logger } from '../../diagnostics/Logger';

export interface ActiveResponseToken {
  sessionId: string;
  responseId: string;
  createdAt: number;
  abortController: AbortController;
  isCancelled: boolean;
}

export type ResponseCancellationListener = (responseId: string, reason: string) => void;

export class ResponseController {
  private static instance: ResponseController | null = null;
  private currentResponse: ActiveResponseToken | null = null;
  private responseCounter = 0;
  private cancellationListeners: Set<ResponseCancellationListener> = new Set();

  static getInstance(): ResponseController {
    if (!this.instance) {
      this.instance = new ResponseController();
    }
    return this.instance;
  }

  /**
   * Creates and registers a new active response token.
   * If a previous response is still in-flight, it is immediately cancelled.
   */
  startNewResponse(sessionId: string): ActiveResponseToken {
    if (this.currentResponse && !this.currentResponse.isCancelled) {
      this.cancelCurrentResponse('Superseded by new response request');
    }

    this.responseCounter++;
    const responseId = `resp-${Date.now()}-${this.responseCounter}`;
    const token: ActiveResponseToken = {
      sessionId,
      responseId,
      createdAt: Date.now(),
      abortController: new AbortController(),
      isCancelled: false,
    };

    this.currentResponse = token;
    return token;
  }

  /**
   * Returns the currently active response token, if any.
   */
  getCurrentResponse(): ActiveResponseToken | null {
    return this.currentResponse;
  }

  /**
   * Returns whether a given response ID is currently active and not cancelled.
   */
  isResponseActive(responseId: string): boolean {
    return (
      this.currentResponse !== null &&
      this.currentResponse.responseId === responseId &&
      !this.currentResponse.isCancelled &&
      !this.currentResponse.abortController.signal.aborted
    );
  }

  /**
   * Checks whether an asynchronous result (LLM chunk, tool result, or TTS audio)
   * is valid to process. If cancelled or superseded, returns false.
   */
  validateAsyncResult(responseId: string): boolean {
    return this.isResponseActive(responseId);
  }

  /**
   * Cancels the active response, triggering the AbortController signal
   * and notifying all registered cancellation listeners.
   */
  cancelCurrentResponse(reason = 'User interruption'): boolean {
    if (!this.currentResponse || this.currentResponse.isCancelled) {
      return false;
    }

    const cancelledId = this.currentResponse.responseId;
    this.currentResponse.isCancelled = true;
    try {
      this.currentResponse.abortController.abort(reason);
    } catch (e) {
      Logger.debug('ResponseController', 'AbortController abort threw', {
        error: e instanceof Error ? e.message : String(e),
      });
    }

    this.notifyCancellation(cancelledId, reason);
    return true;
  }

  /**
   * Cancels a specific response by ID if it is currently active.
   */
  cancelResponseById(responseId: string, reason = 'Targeted cancellation'): boolean {
    if (this.currentResponse && this.currentResponse.responseId === responseId) {
      return this.cancelCurrentResponse(reason);
    }
    return false;
  }

  /**
   * Subscribes to response cancellation events.
   */
  onCancelled(listener: ResponseCancellationListener): () => void {
    this.cancellationListeners.add(listener);
    return () => this.cancellationListeners.delete(listener);
  }

  /**
   * Clears the current response state and aborts any active controller.
   */
  clear(): void {
    if (this.currentResponse && !this.currentResponse.isCancelled) {
      this.cancelCurrentResponse('Controller cleared');
    }
    this.currentResponse = null;
  }

  private notifyCancellation(responseId: string, reason: string): void {
    this.cancellationListeners.forEach((listener) => {
      try {
        listener(responseId, reason);
      } catch (err) {
        Logger.warn('ResponseController', 'Cancellation listener threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }
}
