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
        try {
          const res = await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify({ enabled: true }));
          return { success: true, message: 'Flashlight toggled.', data: res };
        } catch (e: any) {
          return { success: false, message: `Torch error: ${e.message}` };
        }
      }

      default:
        return { success: false, message: `Unsupported system action: ${action}` };
    }
  }
}
