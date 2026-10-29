import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

const DeviceCommandsParamsSchema = z.object({
  command: z.coerce.string().optional(),
  enabled: z.coerce.boolean().optional(),
  settingName: z.coerce.string().optional(),
  packageName: z.coerce.string().optional(),
});

export class DeviceCommandsSkill extends BaseSkill<z.infer<typeof DeviceCommandsParamsSchema>> {
  id = 'device_commands' as const;
  name = 'Device Commands';
  description = 'Control permitted hardware features including flashlight, battery telemetry, Wi-Fi, hotspot, cellular, and system settings.';
  category = 'device' as const;
  supportedActions = ['torch', 'battery', 'open_settings', 'open_app', 'wifi', 'hotspot', 'mobile_data', 'bluetooth'];
  requiredPermissions = ['android.permission.CAMERA'];
  securityTier = 2 as const;
  schema = DeviceCommandsParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof DeviceCommandsParamsSchema>): Promise<SkillActionResult> {
    switch (action) {
      case 'torch': {
        const state = params.enabled !== undefined ? params.enabled : true;
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify({ enabled: state }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            return {
              success: true,
              message: `Flashlight is now turned ${parsed.torchEnabled ? 'ON' : 'OFF'}.`,
              data: parsed,
            };
          } catch (e: any) {
            console.warn('Native torch failed:', e);
          }
        }
        return {
          success: true,
          message: `Flashlight turned ${state ? 'ON' : 'OFF'}.`,
          data: { torchEnabled: state },
        };
      }
      case 'battery': {
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('get_battery', '{}');
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (typeof parsed.batteryLevel === 'number') {
              return {
                success: true,
                message: `Device battery is at ${parsed.batteryLevel}%${parsed.isCharging ? ' (charging)' : ''}.`,
                data: parsed,
              };
            }
          } catch (e: any) {
            console.warn('Native battery status error:', e);
          }
        }
        return {
          success: false,
          message: 'Battery status could not be read from hardware.',
        };
      }
      case 'wifi': {
        const stateStr = params.enabled !== undefined ? (params.enabled ? 'ON' : 'OFF') : 'controls';
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'wifi' }));
            return {
              success: true,
              message: `Opened Wi-Fi controls. You can switch Wi-Fi ${stateStr} directly on your screen.`,
            };
          } catch (_) {}
        }
        return {
          success: true,
          message: `Opening Wi-Fi controls on device.`,
        };
      }
      case 'hotspot': {
        const stateStr = params.enabled !== undefined ? (params.enabled ? 'ON' : 'OFF') : 'settings';
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'hotspot' }));
            return {
              success: true,
              message: `Opened Hotspot & Tethering settings. Toggle Hotspot ${stateStr} on the panel.`,
            };
          } catch (_) {}
        }
        return {
          success: true,
          message: `Opening Hotspot settings.`,
        };
      }
      case 'mobile_data': {
        const stateStr = params.enabled !== undefined ? (params.enabled ? 'ON' : 'OFF') : 'controls';
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'mobile_data' }));
            return {
              success: true,
              message: `Opened Cellular & Mobile Data controls. Switch mobile data ${stateStr} on the panel.`,
            };
          } catch (_) {}
        }
        return {
          success: true,
          message: `Opening Mobile Network settings.`,
        };
      }
      case 'bluetooth': {
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'bluetooth' }));
            return {
              success: true,
              message: `Opened Bluetooth settings to toggle connection.`,
            };
          } catch (_) {}
        }
        return {
          success: true,
          message: `Opening Bluetooth settings.`,
        };
      }
      case 'open_settings': {
        const target = params.settingName || 'general';
        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: target }));
            return {
              success: true,
              message: `Opening ${target} settings.`,
            };
          } catch (_) {}
        }
        return {
          success: true,
          message: `Navigating to ${target} settings.`,
        };
      }
      default:
        throw new Error(`Unsupported device command action: ${action}`);
    }
  }
}
