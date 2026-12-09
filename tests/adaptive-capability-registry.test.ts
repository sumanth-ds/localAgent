import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { CapabilityRegistry, type RuntimeProbeAdapter } from '../src/engine/ai/adaptive/CapabilityRegistry';

function makeAdapter(overrides: Partial<RuntimeProbeAdapter> = {}): RuntimeProbeAdapter {
  return {
    runtimeId: 'litert-lm',
    backendName: 'LiteRT-LM CPU',
    accelerator: 'CPU',
    isPackaged: async () => true,
    canLoadNativeLibrary: async () => true,
    isAcceleratorAvailable: async () => true,
    isModelCompatible: async () => true,
    initializeTestWorkload: async () => true,
    runValidationInference: async () => ({
      passed: true,
      timeToFirstTokenMs: 120,
      prefillTokensPerSec: 32,
      decodeTokensPerSec: 18,
    }),
    supportedModels: () => ['qwen3-0.6b-litertlm'],
    supportedPrecisions: () => ['INT4'],
    supportedOperators: () => ['transformer'],
    ...overrides,
  };
}

describe('CapabilityRegistry Runtime Probing', () => {
  test('records validated backend only after all 7 probe steps pass', async () => {
    const registry = new CapabilityRegistry();
    const cap = await registry.probeBackend(makeAdapter(), '/models/qwen.litertlm', 'INT4');

    assert.equal(cap.initializedSuccessfully, true);
    assert.equal(cap.validationInferencePassed, true);
    assert.equal(registry.getValidated().length, 1);
  });

  test('rejects backend when validation inference fails even if initialization succeeded', async () => {
    const registry = new CapabilityRegistry();
    const cap = await registry.probeBackend(
      makeAdapter({
        backendName: 'LiteRT-LM GPU',
        accelerator: 'GPU',
        runValidationInference: async () => ({ passed: false, error: 'NaN output' }),
      }),
      '/models/qwen.litertlm',
      'INT4'
    );

    assert.equal(cap.initializedSuccessfully, true);
    assert.equal(cap.validationInferencePassed, false);
    assert.equal(cap.failureReason, 'NaN output');
    assert.equal(registry.getValidated().length, 0);
  });

  test('markUnhealthy removes backend from validated candidates', async () => {
    const registry = new CapabilityRegistry();
    await registry.probeBackend(makeAdapter({ accelerator: 'GPU', backendName: 'GPU' }), '/m.litertlm', 'INT4');
    assert.equal(registry.getValidated().length, 1);

    registry.markUnhealthy('litert-lm', 'GPU', 'Driver crash');
    assert.equal(registry.getValidated().length, 0);
  });
});
