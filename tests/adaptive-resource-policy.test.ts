import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEstimator } from '../src/engine/ai/adaptive/MemoryEstimator';
import { OptimizationPolicy } from '../src/engine/ai/adaptive/OptimizationPolicy';

describe('MemoryEstimator & OptimizationPolicy', () => {
  test('MemoryEstimator includes weights, KV cache, runtime, workspace, and app baseline', () => {
    const est = MemoryEstimator.estimate({
      weightBytes: 600 * 1024 * 1024,
      contextLength: 2048,
      kvCacheParams: {
        numLayers: 28,
        numKvHeads: 8,
        headDim: 128,
        kvPrecisionBytes: 2,
      },
    });

    assert.ok(est.kvCacheBytes > 0);
    assert.ok(est.totalRequiredBytes > est.weightsBytes + est.kvCacheBytes);
    assert.equal(MemoryEstimator.fitsAvailableMemory(est, 4 * 1024 * 1024 * 1024), true);
    assert.equal(MemoryEstimator.fitsAvailableMemory(est, 512 * 1024 * 1024), false);
    assert.equal(MemoryEstimator.fitsAvailableMemory(est, null), false);
  });

  test('OptimizationPolicy applies hysteresis and never switches mid-generation', () => {
    const policy = new OptimizationPolicy(2, 30_000);

    // Mid-generation moderate thermal must not switch
    const midGen = policy.evaluate({
      thermalStatus: 'MODERATE',
      batteryPercent: 80,
      isCharging: false,
      isPowerSaveMode: false,
      lowMemoryDevice: false,
      availableMemoryBytes: 3_000_000_000,
      isGenerating: true,
      timestampMs: 1000,
    });
    assert.equal(midGen.tier, 'FULL');
    assert.equal(midGen.changed, false);

    // Sample 1 of sustained MODERATE when idle -> hysteresis holds FULL
    const s1 = policy.evaluate({
      thermalStatus: 'MODERATE',
      batteryPercent: 80,
      isCharging: false,
      isPowerSaveMode: false,
      lowMemoryDevice: false,
      availableMemoryBytes: 3_000_000_000,
      isGenerating: false,
      timestampMs: 2000,
    });
    assert.equal(s1.tier, 'FULL');

    // Sample 2 of sustained MODERATE -> downgrades to BALANCED
    const s2 = policy.evaluate({
      thermalStatus: 'MODERATE',
      batteryPercent: 80,
      isCharging: false,
      isPowerSaveMode: false,
      lowMemoryDevice: false,
      availableMemoryBytes: 3_000_000_000,
      isGenerating: false,
      timestampMs: 3000,
    });
    assert.equal(s2.tier, 'BALANCED');
    assert.equal(s2.changed, true);

    // Immediate NORMAL sample within cooldown -> remains BALANCED
    const earlyNormal = policy.evaluate({
      thermalStatus: 'NORMAL',
      batteryPercent: 80,
      isCharging: false,
      isPowerSaveMode: false,
      lowMemoryDevice: false,
      availableMemoryBytes: 3_000_000_000,
      isGenerating: false,
      timestampMs: 10_000,
    });
    assert.equal(earlyNormal.tier, 'BALANCED');

    // After 30s cooldown -> recovers to FULL
    const recovered = policy.evaluate({
      thermalStatus: 'NORMAL',
      batteryPercent: 80,
      isCharging: false,
      isPowerSaveMode: false,
      lowMemoryDevice: false,
      availableMemoryBytes: 3_000_000_000,
      isGenerating: false,
      timestampMs: 35_000,
    });
    assert.equal(recovered.tier, 'FULL');
    assert.equal(recovered.changed, true);
  });
});
