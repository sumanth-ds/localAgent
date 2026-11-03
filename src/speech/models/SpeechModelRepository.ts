import * as SecureStore from 'expo-secure-store';

/** All possible installation states for a Sherpa-ONNX speech model. */
export type ModelInstallState =
  | 'NOT_INSTALLED'
  | 'QUEUED'
  | 'DOWNLOADING'
  | 'VERIFYING'
  | 'INSTALLING'
  | 'READY'
  | 'DOWNLOAD_FAILED'
  | 'CHECKSUM_FAILED'
  | 'INSTALL_FAILED'
  | 'INSUFFICIENT_STORAGE'
  | 'INCOMPATIBLE_MODEL';

const STORAGE_KEY = 'speech-model-states-v1';

/**
 * Tracks the install state of every known speech model, persisted across app
 * restarts via `AsyncStorage`.
 *
 * Usage:
 * ```ts
 * const repo = new SpeechModelRepository();
 * await repo.hydrate();
 * repo.setState('sherpa-zipformer-en-20m-int8', 'DOWNLOADING');
 * await repo.persist();
 * ```
 */
export class SpeechModelRepository {
  private states: Map<string, ModelInstallState> = new Map();

  /**
   * Returns the current install state for `modelId`.
   * Defaults to `'NOT_INSTALLED'` for models that have never been seen.
   */
  getState(modelId: string): ModelInstallState {
    return this.states.get(modelId) ?? 'NOT_INSTALLED';
  }

  /**
   * Updates the install state for `modelId`.
   * Changes are only persisted when `persist()` is explicitly called.
   */
  setState(modelId: string, state: ModelInstallState): void {
    this.states.set(modelId, state);
  }

  /**
   * Returns an array of model IDs that are in the `'READY'` state.
   */
  getInstalledModels(): string[] {
    const result: string[] = [];
    for (const [id, state] of this.states) {
      if (state === 'READY') result.push(id);
    }
    return result;
  }

  /**
   * Returns `true` if the model is installed and ready to use.
   */
  isReady(modelId: string): boolean {
    return this.getState(modelId) === 'READY';
  }

  /**
   * Serialises the current state map to `AsyncStorage`.
   * Call this after any `setState` that should survive an app restart.
   */
  async persist(): Promise<void> {
    try {
      const obj: Record<string, string> = {};
      for (const [id, state] of this.states) {
        obj[id] = state;
      }
      await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(obj));
    } catch (err) {
      console.warn('[SpeechModelRepository] Failed to persist states:', err);
    }
  }

  /**
   * Loads the previously-persisted state map from `AsyncStorage`.
   * Should be called once during app startup before any state is read.
   */
  async hydrate(): Promise<void> {
    try {
      const raw = await SecureStore.getItemAsync(STORAGE_KEY);
      if (!raw) return;
      const obj: unknown = JSON.parse(raw);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        for (const [id, state] of Object.entries(obj as Record<string, string>)) {
          this.states.set(id, state as ModelInstallState);
        }
      }
    } catch (err) {
      console.warn('[SpeechModelRepository] Failed to hydrate states:', err);
    }
  }
}
