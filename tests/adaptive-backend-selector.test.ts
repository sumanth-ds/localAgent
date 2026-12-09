import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveBackendSelector } from '../src/engine/ai/adaptive/BackendSelector';
import type { BackendCapabilities } from '../src/engine/ai/adaptive/BackendCapabilities';
import { createUnknownDeviceProfile } from '../src/engine/ai/adaptive/DeviceProfile';

function makeCap(overrides: Partial<BackendCapabilities>): BackendCapabilities {
  return {
    backendName: 'LiteRT-LM CPU',
    runtimeId: 'litert-lm',
    accelerator: 'CPU',
    supportedModels: ['qwen3-0.6b-litertlm'],
    supportedPrecisions: ['INT4'],
    supportedOperators: ['transformer'],
    initializedSuccessfully: true,
    validationInferencePassed: true,
    timeToFirstTokenMs: 150,
    decodeTokensPerSec: 16,
    probedAtMs: Date.now(),
    ...overrides,
  };
}

describe('AdaptiveBackendSelector', () => {
  test('excludes experimental NPU by default and selects validated GPU over CPU on flagship', () => {
    const profile = createUnknownDeviceProfile();
    profile.memory.totalMemoryBytes = 12 * 1024 * 1024 * 1024;
    profile.memory.availableMemoryBytes = 6 * 1024 * 1024 * 1024;
    profile.gpu.renderer = 'Adreno (TM) 750';

    const result = AdaptiveBackendSelector.select(
      [
        makeCap({ accelerator: 'NPU', backendName: 'Hexagon NPU', decodeTokensPerSec: 60 }),
        makeCap({ accelerator: 'GPU', backendName: 'LiteRT-LM GPU', decodeTokensPerSec: 32, timeToFirstTokenMs: 80 }),
        makeCap({ accelerator: 'CPU', backendName: 'LiteRT-LM CPU', decodeTokensPerSec: 14, timeToFirstTokenMs: 180 }),
      ],
      profile,
      {
        modelId: 'qwen3-0.6b-litertlm',
        quantization: 'INT4',
        requiredMemoryBytes: 1_100_000_000,
      }
    );

    assert.equal(result.selected?.capability.accelerator, 'GPU');
    assert.ok(result.rejected.some((r) => r.accelerator === 'NPU'));
  });

  test('blocks Adreno 600 GPU and falls back to CPU', () => {
    const profile = createUnknownDeviceProfile();
    profile.memory.totalMemoryBytes = 8 * 1024 * 1024 * 1024;
    profile.memory.availableMemoryBytes = 4 * 1024 * 1024 * 1024;
    profile.gpu.renderer = 'Adreno (TM) 660';

    const result = AdaptiveBackendSelector.select(
      [
        makeCap({ accelerator: 'GPU', backendName: 'LiteRT-LM GPU', decodeTokensPerSec: 25 }),
        makeCap({ accelerator: 'CPU', backendName: 'LiteRT-LM CPU', decodeTokensPerSec: 12 }),
      ],
      profile,
      {
        modelId: 'qwen3-0.6b-litertlm',
        quantization: 'INT4',
        requiredMemoryBytes: 1_000_000_000,
      }
    );

    assert.equal(result.selected?.capability.accelerator, 'CPU');
    assert.ok(result.rejected.some((r) => r.accelerator === 'GPU' && r.reason.includes('Adreno 600')));
  });
});
