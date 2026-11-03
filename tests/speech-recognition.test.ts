import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeWER, computeRTF } from '../src/speech/diagnostics/SpeechMetrics';
import { validateSpeechPreferences } from '../src/speech/manager/SpeechConfigValidator';
import { resolveSpeechModel, resolveEngine } from '../src/speech/manager/SpeechCapabilityResolver';
import type { SpeechModelManifest } from '../src/speech/models/SpeechModelCatalog';
import type { DeviceCapabilities } from '../src/speech/device/DeviceCapabilityService';
import type { UserSpeechPreferences } from '../src/speech/contracts/SpeechConfig';

describe('SpeechMetrics', () => {
  it('computes RTF correctly', () => {
    assert.equal(computeRTF(2000, 10000), 0.2);
    assert.equal(computeRTF(500, 0), 0);
  });

  it('computes WER accurately with substitutions, deletions, and insertions', () => {
    assert.equal(computeWER('hello world', 'hello world'), 0);
    // 1 substitution out of 2 words: 50%
    assert.equal(computeWER('hello there', 'hello world'), 0.5);
    // 1 deletion out of 2 words: 50%
    assert.equal(computeWER('hello', 'hello world'), 0.5);
    // Case and punctuation invariant
    assert.equal(computeWER('Hello, World!', 'hello world'), 0);
  });
});

describe('SpeechConfigValidator', () => {
  it('validates sound user preferences', () => {
    const validPrefs: UserSpeechPreferences = {
      enginePreference: 'automatic',
      language: 'en-IN',
      offlineOnly: true,
      performanceProfile: 'balanced',
    };
    assert.equal(validateSpeechPreferences(validPrefs).valid, true);
  });

  it('rejects empty language', () => {
    const invalidPrefs: UserSpeechPreferences = {
      enginePreference: 'automatic',
      language: '',
      offlineOnly: false,
      performanceProfile: 'battery',
    };
    assert.equal(validateSpeechPreferences(invalidPrefs).valid, false);
  });
});

describe('SpeechCapabilityResolver', () => {
  const dummyDevice: DeviceCapabilities = {
    androidApiLevel: 33,
    supportedAbis: ['arm64-v8a'],
    totalRamMb: 6144,
    availableStorageMb: 12000,
    cpuCores: 8,
    manufacturer: 'Google',
    model: 'Pixel 7',
    hasOnDeviceSpeechRecognition: true,
  };

  const dummyModels: SpeechModelManifest[] = [
    {
      id: 'small-en',
      displayName: 'Small English',
      languages: ['en-US', 'en-IN'],
      architecture: 'zipformer2',
      recognitionMode: 'streaming',
      quantization: 'int8',
      files: [{ name: 'm.onnx', url: 'https://ex.com', sizeBytes: 20_000_000, sha256: 'abc' }],
      compatibility: { minimumAndroidApi: 26, supportedAbis: ['arm64-v8a'], minimumRamMb: 2048, recommendedRamMb: 3072 },
      runtime: { provider: 'cpu', defaultThreads: 4 },
      license: { name: 'Apache-2.0', url: '' },
      release: { status: 'stable', releasedAt: '2024-01-01' },
    },
    {
      id: 'large-en',
      displayName: 'Large English',
      languages: ['en-US', 'en-IN'],
      architecture: 'zipformer2',
      recognitionMode: 'streaming',
      quantization: 'fp16',
      files: [{ name: 'm.onnx', url: 'https://ex.com', sizeBytes: 80_000_000, sha256: 'xyz' }],
      compatibility: { minimumAndroidApi: 26, supportedAbis: ['arm64-v8a'], minimumRamMb: 4096, recommendedRamMb: 6144 },
      runtime: { provider: 'cpu', defaultThreads: 4 },
      license: { name: 'Apache-2.0', url: '' },
      release: { status: 'stable', releasedAt: '2024-01-01' },
    },
  ];

  it('filters models matching battery vs quality profiles', () => {
    const battery = resolveSpeechModel(dummyModels, dummyDevice, 'en-IN', 'battery');
    assert.equal(battery[0].id, 'small-en');

    const quality = resolveSpeechModel(dummyModels, dummyDevice, 'en-IN', 'quality');
    assert.equal(quality[0].id, 'large-en');
  });

  it('resolves engine to sherpa-onnx when offlineOnly is requested and installed model exists', () => {
    const prefs: UserSpeechPreferences = {
      enginePreference: 'automatic',
      language: 'en-IN',
      offlineOnly: true,
      performanceProfile: 'balanced',
    };
    const engine = resolveEngine(prefs, dummyDevice, dummyModels);
    assert.equal(engine, 'sherpa-onnx');
  });

  it('honors explicit user engine override', () => {
    const prefs: UserSpeechPreferences = {
      enginePreference: 'android',
      language: 'en-IN',
      offlineOnly: false,
      performanceProfile: 'balanced',
    };
    const engine = resolveEngine(prefs, dummyDevice, dummyModels);
    assert.equal(engine, 'android');
  });
});
