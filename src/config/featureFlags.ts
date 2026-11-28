export const diagnosticsEnabled =
  __DEV__ || process.env.EXPO_PUBLIC_QA_DIAGNOSTICS === 'true';

/**
 * LiteRT-LM is the active primary local LLM runtime.
 * Can be explicitly disabled with EXPO_PUBLIC_USE_LITERT_LM=false if needed.
 */
export const useLiteRtLmRuntime =
  process.env.EXPO_PUBLIC_USE_LITERT_LM !== 'false';
