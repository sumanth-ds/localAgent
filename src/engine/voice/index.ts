/**
 * Voice Engine - Unified Export
 * High-quality STT with near-zero latency
 */

// Core engines
export { VoiceSessionController } from './VoiceSessionController';
export { NativeSpeechEngine } from './NativeSpeechEngine';
export { SherpaSpeechEngine } from './SherpaSpeechEngine';
export { LocalTTSEngine } from './LocalTTSEngine';

// Hybrid STT Engine (Phases 1-8)
export { HybridSTTEngine, type HybridSTTConfig, type TranscriptionResult, type TranscribeParams } from './HybridSTTEngine';

// Phase 1: Audio Preprocessing
export { AudioPreprocessor, type AudioFeatures, type PreprocessorConfig } from './AudioPreprocessor';

// Phase 2: Ensemble Strategy
export { EnsembleSTTEngine, type STTResult, type EnsembleResult, type EnsembleConfig } from './EnsembleSTTEngine';

// Phase 3: Accent Adaptation
export { AccentAdaptationEngine, type AccentProfile, type UserProfile } from './AccentAdaptationEngine';

// Phase 4: Speed Adaptation
export { SpeedAdaptiveSTT, type SpeechRateAnalysis, type STTSpeedConfig } from './SpeedAdaptiveSTT';

// Phase 5: Context-Aware STT
export { ContextAwareSTT, type ConversationContext, type LanguageModelBoost } from './ContextAwareSTT';

// Modular Voice Architecture (Interruption, Response, AudioPlayback, Microphone)
export * from './modular';

// Utilities
export { AudioPipeline } from './AudioPipeline';
export { WakeWordEngine } from './WakeWordEngine';
