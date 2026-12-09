import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createUnknownDeviceProfile, DeviceProfilerService } from '../src/engine/ai/adaptive/DeviceProfile';
import { ChipsetHardwareDetector } from '../src/engine/ai/hal/ChipsetHardwareDetector';

describe('Adaptive DeviceProfiler & Hardware Detection', () => {
  test('createUnknownDeviceProfile treats unknown hardware as unknown, not supported', () => {
    const profile = createUnknownDeviceProfile();
    assert.equal(profile.manufacturer, 'unknown');
    assert.equal(profile.model, 'unknown');
    assert.equal(profile.gpu.vendor, 'unknown');
    assert.equal(profile.gpu.renderer, 'unknown');
    assert.equal(profile.npu.vendor, 'unknown');
    assert.equal(profile.npu.supported, false);
    assert.equal(profile.thermal.status, 'UNKNOWN');
    assert.equal(profile.thermal.supported, false);
  });

  test('DeviceProfilerService falls back safely to unknown profile when native module is absent', async () => {
    DeviceProfilerService.clearCache();
    const profile = await DeviceProfilerService.getProfile(true);
    assert.equal(profile.manufacturer, 'unknown');
    assert.equal(profile.npu.supported, false);
  });

  test('ChipsetHardwareDetector does not fabricate NPU or GPU support from SoC name alone', () => {
    const qcom = ChipsetHardwareDetector.analyzeHardwareProfile({
      socModel: 'Snapdragon 8 Gen 3',
      physicalGpuName: 'Adreno 750',
    });
    assert.equal(qcom.hasHexagonNpu, false);
    assert.equal(qcom.hasOpenClGpu, false);
    assert.equal(qcom.hasVulkanGpu, false);
    assert.equal(qcom.isNnapiDeprecated, true);

    const mtk = ChipsetHardwareDetector.analyzeHardwareProfile({
      socModel: 'MediaTek Dimensity 9300',
      physicalGpuName: 'Mali-G720',
    });
    assert.equal(mtk.hasMediaTekNeuroPilot, false);
    assert.equal(mtk.hasOpenClGpu, false);
    assert.equal(mtk.hasVulkanGpu, false);
  });
});
