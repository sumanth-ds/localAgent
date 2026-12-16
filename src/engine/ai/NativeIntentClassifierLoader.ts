import ExpoLocalAi from '../../../modules/expo-local-ai/src';
import { SiameseIntentClassifier } from '../agent/SiameseIntentClassifier';
import { ModelIntegrityVerifier } from './ModelIntegrityVerifier';
import type { LidsNetManifest, OnnxIntentSessionRunner } from './OnnxIntentClassifierRuntime';

export interface NativeIntentLoadResult {
  loaded: boolean;
  backend: 'lidsnet-onnx' | 'siamese-local-proto';
  reason?: string;
}

export interface NativeIntentLoadOptions {
  modelPath: string;
  manifest: LidsNetManifest;
  /** Precomputed SHA-256 of the local model file when available */
  actualSha256?: string;
  /** Actual file size in bytes when available */
  actualSizeBytes?: number;
}

/**
 * Verifies a local LIDSNet ONNX model against its manifest and binds it to
 * SiameseIntentClassifier via ExpoLocalAi. Falls back safely to
 * LocalSiameseIntentRuntime on any integrity, missing-file, or native-module error.
 */
export async function loadNativeIntentClassifier(
  options: NativeIntentLoadOptions
): Promise<NativeIntentLoadResult> {
  const { modelPath, manifest, actualSha256, actualSizeBytes } = options;

  const manifestCheck = ModelIntegrityVerifier.validateManifestEntry({
    modelId: manifest.modelFile,
    version: '1.0.0',
    expectedSha256: manifest.sha256,
    expectedSizeBytes: manifest.sizeBytes,
    format: 'ONNX',
  });
  if (!manifestCheck.valid) {
    return {
      loaded: false,
      backend: 'siamese-local-proto',
      reason: manifestCheck.reason,
    };
  }

  if (actualSha256 !== undefined && !ModelIntegrityVerifier.verifyFileHash(actualSha256, manifest.sha256)) {
    return {
      loaded: false,
      backend: 'siamese-local-proto',
      reason: 'SHA-256 checksum mismatch for LIDSNet model file',
    };
  }

  if (
    actualSizeBytes !== undefined &&
    !ModelIntegrityVerifier.verifyFileSize(actualSizeBytes, manifest.sizeBytes)
  ) {
    return {
      loaded: false,
      backend: 'siamese-local-proto',
      reason: 'File size mismatch for LIDSNet model file',
    };
  }

  const native = ExpoLocalAi;
  if (
    !native ||
    typeof native.initializeIntentClassifierAsync !== 'function' ||
    typeof native.classifyIntentAsync !== 'function'
  ) {
    return {
      loaded: false,
      backend: 'siamese-local-proto',
      reason: 'ExpoLocalAi native intent classifier module is unavailable',
    };
  }

  const initResult = await native.initializeIntentClassifierAsync(modelPath);
  if (!initResult?.success) {
    return {
      loaded: false,
      backend: 'siamese-local-proto',
      reason: initResult?.error ?? 'Failed to initialize native ONNX intent classifier',
    };
  }

  const classifyFn = native.classifyIntentAsync.bind(native);
  const runner: OnnxIntentSessionRunner = {
    runLogits: async (wordIds, charIds, maxWords, maxCharsPerWord, signal) => {
      if (signal?.aborted) {
        return [];
      }
      return classifyFn({
        wordIds: Array.from(wordIds),
        charIds: Array.from(charIds),
        maxWords,
        maxCharsPerWord,
      });
    },
  };

  const activated = SiameseIntentClassifier.getInstance().configureOnnxRuntime(manifest, runner);
  return {
    loaded: activated,
    backend: activated ? 'lidsnet-onnx' : 'siamese-local-proto',
  };
}
