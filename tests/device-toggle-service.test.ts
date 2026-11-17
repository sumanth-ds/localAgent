import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DeviceToggleService,
  type IDeviceToolsContract,
} from '../src/features/voice/services/DeviceToggleService';

class MockDeviceTools implements IDeviceToolsContract {
  public executedTools: { toolName: string; params: string }[] = [];
  public shouldThrow = false;

  async executeTool(toolName: string, jsonParams: string) {
    if (this.shouldThrow) throw new Error('Tool execution failure');
    this.executedTools.push({ toolName, params: jsonParams });
    return { status: 'success' };
  }
}

describe('DeviceToggleService Architecture & Execution', () => {
  let mockTools: MockDeviceTools;
  let service: DeviceToggleService;

  beforeEach(() => {
    mockTools = new MockDeviceTools();
    service = new DeviceToggleService(mockTools);
    DeviceToggleService.resetInstanceForTesting(service);
  });

  afterEach(() => {
    DeviceToggleService.resetInstanceForTesting(null);
  });

  it('provides a singleton instance via getInstance()', () => {
    const s1 = DeviceToggleService.getInstance();
    const s2 = DeviceToggleService.getInstance();
    assert.equal(s1, s2);
  });

  it('executes toggle_torch for torch and flashlight toggles', async () => {
    const res1 = await service.executeToggle('torch', true);
    assert.equal(res1, true);
    assert.deepEqual(mockTools.executedTools[0], {
      toolName: 'toggle_torch',
      params: JSON.stringify({ enabled: true }),
    });

    const res2 = await service.executeToggle('flashlight', false);
    assert.equal(res2, true);
    assert.deepEqual(mockTools.executedTools[1], {
      toolName: 'toggle_torch',
      params: JSON.stringify({ enabled: false }),
    });
  });

  it('executes open_settings for wifi toggle', async () => {
    const res = await service.executeToggle('wifi', true);
    assert.equal(res, true);
    assert.deepEqual(mockTools.executedTools[0], {
      toolName: 'open_settings',
      params: JSON.stringify({ setting: 'wifi' }),
    });
  });

  it('executes open_settings for bluetooth toggle', async () => {
    const res = await service.executeToggle('bluetooth', true);
    assert.equal(res, true);
    assert.deepEqual(mockTools.executedTools[0], {
      toolName: 'open_settings',
      params: JSON.stringify({ setting: 'bluetooth' }),
    });
  });

  it('returns false for unknown toggle id', async () => {
    const res = await service.executeToggle('unknown_hardware_feature', true);
    assert.equal(res, false);
    assert.equal(mockTools.executedTools.length, 0);
  });
});
