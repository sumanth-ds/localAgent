export type StreamingTokenListener = (text: string) => void;

export interface StreamingTokenBufferOptions {
  flushIntervalMs?: number;
  checkpointIntervalMs?: number;
  onCheckpoint?: (messageId: string, text: string) => void;
}

interface ActiveStreamState {
  text: string;
  pendingFlush: boolean;
  lastCheckpointAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Batches high-frequency LLM token callbacks into ~40ms UI updates and
 * notifies only subscribers bound to the active streaming message ID.
 */
export class StreamingTokenBuffer {
  private static instance: StreamingTokenBuffer | null = null;

  private readonly flushIntervalMs: number;
  private readonly checkpointIntervalMs: number;
  private readonly onCheckpoint?: (messageId: string, text: string) => void;
  private readonly streams = new Map<string, ActiveStreamState>();
  private readonly listeners = new Map<string, Set<StreamingTokenListener>>();

  constructor(options: StreamingTokenBufferOptions = {}) {
    this.flushIntervalMs = Math.max(16, options.flushIntervalMs ?? 40);
    this.checkpointIntervalMs = Math.max(100, options.checkpointIntervalMs ?? 400);
    this.onCheckpoint = options.onCheckpoint;
  }

  static getInstance(): StreamingTokenBuffer {
    if (!StreamingTokenBuffer.instance) {
      StreamingTokenBuffer.instance = new StreamingTokenBuffer();
    }
    return StreamingTokenBuffer.instance;
  }

  start(messageId: string, initialText = ''): void {
    this.clearTimer(messageId);
    this.streams.set(messageId, {
      text: initialText,
      pendingFlush: false,
      lastCheckpointAt: Date.now(),
      timer: null,
    });
    this.notify(messageId, initialText);
  }

  pushToken(messageId: string, token: string): void {
    if (!token) return;
    let state = this.streams.get(messageId);
    if (!state) {
      state = {
        text: '',
        pendingFlush: false,
        lastCheckpointAt: Date.now(),
        timer: null,
      };
      this.streams.set(messageId, state);
    }

    state.text += token;
    state.pendingFlush = true;

    if (!state.timer) {
      state.timer = setTimeout(() => {
        this.flush(messageId);
      }, this.flushIntervalMs);
    }
  }

  flush(messageId: string): string {
    const state = this.streams.get(messageId);
    if (!state) return '';

    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }

    if (state.pendingFlush) {
      state.pendingFlush = false;
      this.notify(messageId, state.text);

      const now = Date.now();
      if (this.onCheckpoint && now - state.lastCheckpointAt >= this.checkpointIntervalMs) {
        state.lastCheckpointAt = now;
        this.onCheckpoint(messageId, state.text);
      }
    }

    return state.text;
  }

  complete(messageId: string): string {
    const finalText = this.flush(messageId);
    if (this.onCheckpoint && finalText.length > 0) {
      this.onCheckpoint(messageId, finalText);
    }
    this.clearTimer(messageId);
    this.streams.delete(messageId);
    return finalText;
  }

  cancel(messageId: string): string {
    const partialText = this.flush(messageId);
    if (this.onCheckpoint && partialText.length > 0) {
      this.onCheckpoint(messageId, partialText);
    }
    this.clearTimer(messageId);
    this.streams.delete(messageId);
    return partialText;
  }

  getText(messageId: string): string {
    return this.streams.get(messageId)?.text ?? '';
  }

  subscribe(messageId: string, listener: StreamingTokenListener): () => void {
    let set = this.listeners.get(messageId);
    if (!set) {
      set = new Set();
      this.listeners.set(messageId, set);
    }
    set.add(listener);

    const existing = this.streams.get(messageId);
    if (existing) {
      listener(existing.text);
    }

    return () => {
      const current = this.listeners.get(messageId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(messageId);
      }
    };
  }

  private notify(messageId: string, text: string): void {
    const subs = this.listeners.get(messageId);
    if (!subs) return;
    for (const listener of subs) {
      listener(text);
    }
  }

  private clearTimer(messageId: string): void {
    const state = this.streams.get(messageId);
    if (state?.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }
}
