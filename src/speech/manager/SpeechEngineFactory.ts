import { AndroidSpeechRecognizerAdapter } from '../adapters/AndroidSpeechRecognizerAdapter';
import { SherpaOnnxAdapter } from '../adapters/SherpaOnnxAdapter';
import type { SpeechEngineAdapter } from '../contracts/SpeechEngine';
import type { SpeechEngineId } from '../contracts/SpeechResult';

/**
 * Instantiates and returns a fresh `SpeechEngineAdapter` for the given engine
 * identifier.
 *
 * Callers are responsible for calling `adapter.initialize(config)` before use
 * and `adapter.destroy()` when done.
 *
 * @param engineId - The engine to create an adapter for.
 * @returns A new, uninitialised adapter instance.
 * @throws {Error} If `engineId` is not a recognised engine.
 */
export function createAdapter(engineId: SpeechEngineId): SpeechEngineAdapter {
  switch (engineId) {
    case 'android':
      return new AndroidSpeechRecognizerAdapter();
    case 'sherpa-onnx':
      return new SherpaOnnxAdapter();
    default: {
      // TypeScript exhaustiveness guard
      const _exhaustive: never = engineId;
      throw new Error(`Unknown engine ID: ${String(_exhaustive)}`);
    }
  }
}
