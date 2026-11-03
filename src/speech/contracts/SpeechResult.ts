/**
 * Identifies which speech recognition engine produced a result.
 */
export type SpeechEngineId = 'android' | 'sherpa-onnx';

/**
 * A single recognition result emitted by a speech engine adapter.
 * Both partial (streaming) and final results share this shape.
 */
export type SpeechResult = {
  /** Session identifier that ties this result to a specific listening session. */
  sessionId: string;
  /** Recognized text transcription. */
  text: string;
  /** `true` when this is the final, committed result for the utterance. */
  isFinal: boolean;
  /** BCP-47 language tag of the recognized speech, when available. */
  language?: string;
  /** Confidence score in [0, 1], when reported by the engine. */
  confidence?: number;
};
