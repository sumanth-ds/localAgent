/**
 * @file DeviceToggleService.ts
 * Application-layer coordinator for hardware and quick settings device toggles.
 * Decouples presentation components from native agent tool bridges and OS system settings intents.
 */

import { Platform, Linking } from 'react-native';
import { Logger } from '../../../engine/diagnostics/Logger';

const isNodeTestEnv =
  typeof process !== 'undefined' &&
  Boolean(process.versions?.node) &&
  !process.env.REACT_NATIVE_RUN;

export interface IDeviceToolsContract {
  executeTool: (toolName: string, jsonParams: string) => Promise<unknown>;
  addListener?: (eventName: string, listener: (event: Record<string, unknown>) => void) => { remove: () => void };
}

function resolveAgentTools(): IDeviceToolsContract | null {
  if (isNodeTestEnv) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../../modules/expo-agent-tools/src');
    return (mod.default || mod) as IDeviceToolsContract;
  } catch (e) {
    Logger.debug('DeviceToggleService', 'expo-agent-tools not available in environment', {
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

export class DeviceToggleService {
  private static instance: DeviceToggleService | null = null;
  private toolsOverride: IDeviceToolsContract | null = null;

  public constructor(toolsOverride?: IDeviceToolsContract) {
    this.toolsOverride = toolsOverride || null;
  }

  public static getInstance(): DeviceToggleService {
    if (!DeviceToggleService.instance) {
      DeviceToggleService.instance = new DeviceToggleService();
    }
    return DeviceToggleService.instance;
  }

  public static resetInstanceForTesting(instance?: DeviceToggleService | null): void {
    DeviceToggleService.instance = instance || null;
  }

  private getTools(): IDeviceToolsContract | null {
    if (this.toolsOverride) return this.toolsOverride;
    return resolveAgentTools();
  }

  public async executeToggle(toggleId: string, enabled: boolean): Promise<boolean> {
    const tools = this.getTools();
    const id = toggleId.toLowerCase();

    if (id === 'torch' || id === 'flashlight') {
      if (tools?.executeTool) {
        const raw = await tools.executeTool('toggle_torch', JSON.stringify({ enabled }));
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object' && (parsed as { status?: string }).status !== 'success') {
          throw new Error(
            (parsed as { message?: string }).message || 'The device did not confirm the flashlight change.'
          );
        }
        return true;
      }
      return false;
    }

    if (id === 'wifi') {
      if (tools?.executeTool) {
        try {
          await tools.executeTool('open_settings', JSON.stringify({ setting: 'wifi' }));
          return true;
        } catch (e) {
          Logger.debug('DeviceToggleService', 'tools.executeTool wifi threw; falling back to OS settings intent', {
            error: e instanceof Error ? e.message : String(e),
          });
          // fallback to OS settings intent
        }
      }
      if (Platform.OS === 'android') {
        await Linking.sendIntent('android.settings.WIFI_SETTINGS');
        return true;
      }
      return false;
    }

    if (id === 'bluetooth') {
      if (tools?.executeTool) {
        try {
          await tools.executeTool('open_settings', JSON.stringify({ setting: 'bluetooth' }));
          return true;
        } catch (e) {
          Logger.debug('DeviceToggleService', 'tools.executeTool bluetooth threw; falling back to OS settings intent', {
            error: e instanceof Error ? e.message : String(e),
          });
          // fallback to OS settings intent
        }
      }
      if (Platform.OS === 'android') {
        await Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS');
        return true;
      }
      return false;
    }

    return false;
  }

  public async queryTorchState(): Promise<boolean | null> {
    const tools = this.getTools();
    if (!tools?.executeTool) return null;
    try {
      const raw = await tools.executeTool('get_torch_state', '{}');
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === 'object' && (parsed as { known?: boolean }).known) {
        return Boolean((parsed as { torchEnabled?: boolean }).torchEnabled);
      }
      return null;
    } catch {
      return null;
    }
  }

  public subscribeToHardwareChanges(
    onChange: (id: string, isEnabled: boolean) => void
  ): () => void {
    const tools = this.getTools();
    if (!tools?.addListener) return () => {};
    try {
      const sub = tools.addListener('onTorchStateChanged', (event) => {
        if (event && typeof event.torchEnabled === 'boolean') {
          onChange('torch', event.torchEnabled);
        }
      });
      return () => sub?.remove?.();
    } catch {
      return () => {};
    }
  }
}
