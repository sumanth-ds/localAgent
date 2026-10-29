import { NativeModules } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

const { ExpoAgentTools } = NativeModules;

export class SystemAppHandler extends BaseAppHandler {
  readonly app: AppTarget = 'system';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    if (!ExpoAgentTools) {
      return { success: false, message: 'Native tools module is not available on this platform.' };
    }

    switch (action) {
      case 'open_settings': {
        const setting = details.settingName || 'general';
        try {
          const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting }));
          return { success: true, message: `Opened device settings (${setting}).`, data: res };
        } catch (e: any) {
          return { success: false, message: `Failed to open settings: ${e.message}` };
        }
      }

      case 'open_app': {
        const pkg = details.packageName || '';
        try {
          const res = await ExpoAgentTools.executeTool('open_app', JSON.stringify({ packageName: pkg }));
          const parsed = JSON.parse(res);
          if (parsed.status === 'success') {
            return { success: true, message: `Opened application.`, data: parsed };
          }
          return { success: false, message: parsed.message || `App not installed on device.` };
        } catch (e: any) {
          return { success: false, message: `Could not launch app: ${e.message}` };
        }
      }

      case 'battery': {
        try {
          const res = await ExpoAgentTools.executeTool('get_battery', '{}');
          const parsed = JSON.parse(res);
          return {
            success: true,
            message: `Battery level is ${parsed.batteryLevel}% (${parsed.isCharging ? 'Charging' : 'Discharging'}).`,
            data: parsed,
          };
        } catch (e: any) {
          return { success: false, message: `Could not read battery: ${e.message}` };
        }
      }

      case 'torch': {
        const state = details.enabled !== undefined ? details.enabled : true;
        try {
          const res = await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify({ enabled: state }));
          return { success: true, message: `Flashlight is now turned ${state ? 'ON' : 'OFF'}.`, data: res };
        } catch (e: any) {
          return { success: false, message: `Torch error: ${e.message}` };
        }
      }

      case 'wifi': {
        try {
          const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'wifi' }));
          return { success: true, message: 'Opened Wi-Fi controls. Toggle Wi-Fi on your screen.', data: res };
        } catch (e: any) {
          return { success: false, message: `Wi-Fi panel error: ${e.message}` };
        }
      }

      case 'hotspot': {
        try {
          const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'hotspot' }));
          return { success: true, message: 'Opened Hotspot & Tethering settings.', data: res };
        } catch (e: any) {
          return { success: false, message: `Hotspot panel error: ${e.message}` };
        }
      }

      case 'mobile_data': {
        try {
          const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'mobile_data' }));
          return { success: true, message: 'Opened Cellular & Mobile Data controls.', data: res };
        } catch (e: any) {
          return { success: false, message: `Mobile data panel error: ${e.message}` };
        }
      }

      case 'bluetooth': {
        try {
          const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'bluetooth' }));
          return { success: true, message: 'Opened Bluetooth settings.', data: res };
        } catch (e: any) {
          return { success: false, message: `Bluetooth error: ${e.message}` };
        }
      }

      default:
        return { success: false, message: `Unsupported system action: ${action}` };
    }
  }
}
