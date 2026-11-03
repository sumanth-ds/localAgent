import type { ResolvedSpeechConfig, UserSpeechPreferences } from '../contracts/SpeechConfig';

/** Result type returned by all validators in this module. */
export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

/**
 * Validates a `UserSpeechPreferences` object for structural correctness.
 *
 * Rules checked:
 * - `language` must be a non-empty string.
 * - `enginePreference` must be one of the known literals.
 * - `performanceProfile` must be one of the known literals.
 *
 * Adapter-level constraints (e.g. whether a language is on-device) are
 * intentionally left to the adapters themselves.
 *
 * @param prefs - The preferences object to validate.
 * @returns `{ valid: true }` or `{ valid: false, reason: string }`.
 */
export function validateSpeechPreferences(
  prefs: UserSpeechPreferences
): ValidationResult {
  if (!prefs.language || typeof prefs.language !== 'string' || prefs.language.trim() === '') {
    return { valid: false, reason: 'language must be a non-empty string.' };
  }

  const validEnginePrefs: ReadonlyArray<UserSpeechPreferences['enginePreference']> = [
    'automatic',
    'android',
    'sherpa-onnx',
  ];
  if (!validEnginePrefs.includes(prefs.enginePreference)) {
    return {
      valid: false,
      reason: `enginePreference must be one of: ${validEnginePrefs.join(', ')}.`,
    };
  }

  const validProfiles: ReadonlyArray<UserSpeechPreferences['performanceProfile']> = [
    'battery',
    'balanced',
    'quality',
  ];
  if (!validProfiles.includes(prefs.performanceProfile)) {
    return {
      valid: false,
      reason: `performanceProfile must be one of: ${validProfiles.join(', ')}.`,
    };
  }

  return { valid: true };
}

/**
 * Validates that a `ResolvedSpeechConfig` is internally consistent.
 *
 * Rules checked:
 * - `language` must be a non-empty string.
 * - When `engine === 'sherpa-onnx'`, `modelId` must be provided.
 * - `threadCount`, when present, must be a positive integer.
 * - `executionProvider`, when present, must be one of the known literals.
 *
 * @param config - The resolved config to validate.
 * @returns `{ valid: true }` or `{ valid: false, reason: string }`.
 */
export function validateResolvedConfig(
  config: ResolvedSpeechConfig
): ValidationResult {
  if (!config.language || typeof config.language !== 'string' || config.language.trim() === '') {
    return { valid: false, reason: 'language must be a non-empty string.' };
  }

  if (config.engine === 'sherpa-onnx' && !config.modelId) {
    return {
      valid: false,
      reason: 'modelId is required when engine is "sherpa-onnx".',
    };
  }

  if (config.threadCount !== undefined) {
    if (!Number.isInteger(config.threadCount) || config.threadCount < 1) {
      return { valid: false, reason: 'threadCount must be a positive integer.' };
    }
  }

  const validProviders: ReadonlyArray<NonNullable<ResolvedSpeechConfig['executionProvider']>> = [
    'cpu',
    'nnapi',
    'qnn',
  ];
  if (
    config.executionProvider !== undefined &&
    !validProviders.includes(config.executionProvider)
  ) {
    return {
      valid: false,
      reason: `executionProvider must be one of: ${validProviders.join(', ')}.`,
    };
  }

  return { valid: true };
}
