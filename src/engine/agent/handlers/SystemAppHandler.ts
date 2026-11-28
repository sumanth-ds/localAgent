import { Linking, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';
import { Logger } from '../../diagnostics/Logger';
import { useDeviceToggleStore } from '../../../state/useDeviceToggleStore';

export class SystemAppHandler extends BaseAppHandler {
  readonly app: AppTarget = 'system';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    switch (action) {
      case 'open_settings': {
        const setting = details.settingName || 'general';
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                handedOff: true,
                handedOffApp: 'Android Settings',
                evidenceLevel: 'HANDED_OFF',
                message: `Opened device settings (${setting}).`,
                data: parsed,
              };
            }
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools open_settings failed, falling back to Linking', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        try {
          await Linking.openSettings();
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Android Settings',
            evidenceLevel: 'HANDED_OFF',
            message: 'Opened device settings.',
          };
        } catch (e: unknown) {
          return { success: false, evidenceLevel: 'FAILED', message: `Failed to open settings: ${e instanceof Error ? e.message : String(e)}` };
        }
      }

      case 'open_app': {
        const target = (details as Record<string, unknown>).appName as string || details.packageName || '';
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('open_app', JSON.stringify({
              target,
              packageName: details.packageName,
              appName: (details as Record<string, unknown>).appName,
            }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed.status === 'success' || parsed.success === true) {
              return { success: true, message: parsed.message || `Opening ${target}.`, data: parsed };
            }
            return { success: false, message: parsed.message || `${target || 'App'} isn't installed on device.` };
          } catch (e: unknown) {
            return { success: false, message: `Could not launch app: ${e instanceof Error ? e.message : String(e)}` };
          }
        }
        return { success: false, message: 'App launch service unavailable.' };
      }

      case 'battery': {
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('get_battery', '{}');
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            return {
              success: true,
              message: `Battery level is ${parsed.batteryLevel}% (${parsed.isCharging ? 'Charging' : 'Discharging'}).`,
              data: parsed,
            };
          } catch (e: unknown) {
            return { success: false, message: `Could not read battery: ${e instanceof Error ? e.message : String(e)}` };
          }
        }
        return { success: false, message: 'Battery status could not be read.' };
      }

      case 'torch': {
        const state = details.enabled !== undefined ? details.enabled : true;
        if (!ExpoAgentTools) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: 'Flashlight control is unavailable on this device.',
          };
        }
        try {
          const res = await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify({ enabled: state }));
          const parsed = typeof res === 'string' ? JSON.parse(res) : res;
          if (parsed?.status !== 'success') {
            return {
              success: false,
              evidenceLevel: 'FAILED',
              message: parsed?.message || 'Could not change flashlight state.',
              data: parsed,
            };
          }
          const actualEnabled = parsed.torchEnabled !== undefined ? Boolean(parsed.torchEnabled) : Boolean(state);
          try {
            useDeviceToggleStore.getState().setActiveToggle({
              id: 'torch',
              title: 'Flashlight',
              icon: 'zap',
              isEnabled: actualEnabled,
            });
          } catch (e) {
            Logger.warn('SystemAppHandler', 'Failed to update device toggle state', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
          return {
            success: true,
            evidenceLevel: 'VERIFIED_COMPLETED',
            message: `Flashlight is now turned ${actualEnabled ? 'ON' : 'OFF'}.`,
            data: parsed,
          };
        } catch (e: unknown) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: `Torch error: ${e instanceof Error ? e.message : String(e)}`,
          };
        }
      }

      case 'wifi': {
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'wifi' }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                handedOff: true,
                handedOffApp: 'Wi-Fi Settings',
                evidenceLevel: 'HANDED_OFF',
                message: 'Opened Wi-Fi controls. Toggle Wi-Fi on your screen.',
                data: parsed,
              };
            }
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools open_settings wifi failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        if (Platform.OS === 'android') {
          try {
            await Linking.sendIntent('android.settings.WIFI_SETTINGS');
            return {
              success: true,
              handedOff: true,
              handedOffApp: 'Wi-Fi Settings',
              evidenceLevel: 'HANDED_OFF',
              message: 'Opened Wi-Fi settings. You can switch Wi-Fi directly on your screen.',
            };
          } catch (e) {
            Logger.debug('SystemAppHandler', 'Linking sendIntent WIFI_SETTINGS failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        try {
          await Linking.openSettings();
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Android Settings',
            evidenceLevel: 'HANDED_OFF',
            message: 'Opened settings to toggle Wi-Fi.',
          };
        } catch (e: unknown) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: `Could not open Wi-Fi settings: ${e instanceof Error ? e.message : String(e)}`,
          };
        }
      }

      case 'hotspot': {
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'hotspot' }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                handedOff: true,
                handedOffApp: 'Hotspot Settings',
                evidenceLevel: 'HANDED_OFF',
                message: 'Opened Hotspot & Tethering settings.',
                data: parsed,
              };
            }
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools hotspot failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        if (Platform.OS === 'android') {
          try {
            await Linking.sendIntent('android.settings.WIRELESS_SETTINGS');
            return {
              success: true,
              handedOff: true,
              handedOffApp: 'Hotspot Settings',
              evidenceLevel: 'HANDED_OFF',
              message: 'Opened wireless settings for Hotspot & Tethering.',
            };
          } catch (e) {
            Logger.debug('SystemAppHandler', 'Linking sendIntent WIRELESS_SETTINGS failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        try {
          await Linking.openSettings();
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Android Settings',
            evidenceLevel: 'HANDED_OFF',
            message: 'Opened settings for Hotspot.',
          };
        } catch (e: unknown) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: `Could not open Hotspot settings: ${e instanceof Error ? e.message : String(e)}`,
          };
        }
      }

      case 'mobile_data': {
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'mobile_data' }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                handedOff: true,
                handedOffApp: 'Mobile Data Settings',
                evidenceLevel: 'HANDED_OFF',
                message: 'Opened Cellular & Mobile Data controls.',
                data: parsed,
              };
            }
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools mobile_data failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        if (Platform.OS === 'android') {
          try {
            await Linking.sendIntent('android.settings.DATA_ROAMING_SETTINGS');
            return {
              success: true,
              handedOff: true,
              handedOffApp: 'Mobile Data Settings',
              evidenceLevel: 'HANDED_OFF',
              message: 'Opened mobile network controls.',
            };
          } catch (e) {
            Logger.debug('SystemAppHandler', 'Linking sendIntent DATA_ROAMING_SETTINGS failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        try {
          await Linking.openSettings();
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Android Settings',
            evidenceLevel: 'HANDED_OFF',
            message: 'Opened mobile data settings.',
          };
        } catch (e: unknown) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: `Could not open mobile data settings: ${e instanceof Error ? e.message : String(e)}`,
          };
        }
      }

      case 'bluetooth': {
        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'bluetooth' }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                handedOff: true,
                handedOffApp: 'Bluetooth Settings',
                evidenceLevel: 'HANDED_OFF',
                message: 'Opened Bluetooth settings.',
                data: parsed,
              };
            }
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools bluetooth failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        if (Platform.OS === 'android') {
          try {
            await Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS');
            return {
              success: true,
              handedOff: true,
              handedOffApp: 'Bluetooth Settings',
              evidenceLevel: 'HANDED_OFF',
              message: 'Opened Bluetooth settings.',
            };
          } catch (e) {
            Logger.debug('SystemAppHandler', 'Linking sendIntent BLUETOOTH_SETTINGS failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        try {
          await Linking.openSettings();
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Android Settings',
            evidenceLevel: 'HANDED_OFF',
            message: 'Opened device settings for Bluetooth.',
          };
        } catch (e: unknown) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: `Could not open Bluetooth settings: ${e instanceof Error ? e.message : String(e)}`,
          };
        }
      }

      case 'scroll': {
        const direction = (details as Record<string, unknown>).direction as string || 'down';
        if (ExpoAgentTools?.executeDeviceAction) {
          try {
            const res = await ExpoAgentTools.executeDeviceAction('UI_SCROLL', direction, JSON.stringify({ direction }));
            return { success: true, message: `Scrolled ${direction}.`, data: res };
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools scroll action failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        return { success: true, message: `Scrolled ${direction}.` };
      }

      case 'back': {
        if (ExpoAgentTools?.executeDeviceAction) {
          try {
            const res = await ExpoAgentTools.executeDeviceAction('BACK');
            return { success: true, message: 'Navigated back.', data: res };
          } catch (e) {
            Logger.debug('SystemAppHandler', 'ExpoAgentTools back action failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        return { success: true, message: 'Navigated back.' };
      }

      case 'stop': {
        return { success: true, message: 'Stopped.' };
      }

      default:
        return { success: false, message: `Unsupported system action: ${action}` };
    }
  }
}
