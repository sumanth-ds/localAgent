import type { SpeechEngineId } from './SpeechResult';

/**
 * User-facing speech preferences stored in the preferences store.
 * These are the raw settings chosen by the user via the UI.
 */
export type UserSpeechPreferences = {
  /**
   * Which engine to use.
   * - `'automatic'` — let the system pick the best engine for the current context.
   * - `'android'`   — always use the Android Speech Recognizer.
   * - `'sherpa-onnx'` — always use the on-device Sherpa-ONNX engine.
   */
  enginePreference: 'automatic' | 'android' | 'sherpa-onnx';
  /** BCP-47 language tag (e.g. `'en-IN'`, `'hi-IN'`). */
  language: string;
  /** If `true`, refuse to fall back to any cloud-assisted recognition path. */
  offlineOnly: boolean;
  /**
   * How to balance battery usage vs. recognition accuracy.
   * - `'battery'`  — smallest / fastest model.
   * - `'balanced'` — middle-of-the-road selection.
   * - `'quality'`  — most accurate model available.
   */
  performanceProfile: 'battery' | 'balanced' | 'quality';
  /** If set, pins a specific Sherpa model ID instead of letting the resolver pick. */
  selectedModelId?: string;
};

/**
 * Runtime configuration passed to a `SpeechEngineAdapter.initialize()` call.
 * Derived from `UserSpeechPreferences` after capability resolution.
 */
export type SpeechConfig = {
  /** The engine that will be used for this session. */
  engine: SpeechEngineId;
  /** BCP-47 language tag. */
  language: string;
  /** Sherpa model identifier (required when `engine === 'sherpa-onnx'`). */
  modelId?: string;
  /** Whether the adapter should refuse network-assisted recognition. */
  offlineOnly: boolean;
  /** The performance profile forwarded from user preferences. */
  performanceProfile: 'battery' | 'balanced' | 'quality';
};

/**
 * Fully-resolved runtime configuration that includes hardware-specific tuning
 * derived from `DeviceCapabilities`.
 */
export type ResolvedSpeechConfig = SpeechConfig & {
  /** Number of CPU threads the engine should use for inference. */
  threadCount?: number;
  /** ONNX Runtime execution provider to prefer. */
  executionProvider?: 'cpu' | 'nnapi' | 'qnn';
};
