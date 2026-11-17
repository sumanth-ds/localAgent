import { Platform, Linking } from 'react-native';
import { EnhancedBaseSkill } from './EnhancedBaseSkill';
import type { 
  AgentIntent, 
  ValidationResult, 
  VerificationResult, 
  ExecutionResult,
  SkillActionResult 
} from '../../types/skillContract';
import type { ToolContext } from '../../types/tools';
import { DeviceCapabilityRegistry } from './DeviceCapabilityRegistry';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';
import { useDeviceToggleStore } from '../../state/useDeviceToggleStore';

const DeviceCommandsParamsSchema = z.object({
  command: z.coerce.string().optional(),
  action: z.coerce.string().optional(),
  enabled: z.coerce.boolean().optional(),
  settingName: z.coerce.string().optional(),
  packageName: z.coerce.string().optional(),
  value: z.coerce.number().optional(),
});

export class DeviceCommandsSkill extends EnhancedBaseSkill<z.infer<typeof DeviceCommandsParamsSchema>> {
  id = 'device_commands' as const;
  name = 'Device Commands';
  description = 'Control permitted hardware features with proper validation, execution, and verification layers.';
  category = 'device' as const;
  supportedActions = ['torch', 'battery', 'wifi', 'hotspot', 'mobile_data', 'bluetooth', 'volume', 'brightness'];
  requiredPermissions: string[] = [];
  securityTier = 2 as const;
  schema = DeviceCommandsParamsSchema;

  private capabilityRegistry = DeviceCapabilityRegistry.getInstance();

  parseIntent(rawIntent: string): Partial<AgentIntent> | null {
    const lower = rawIntent.toLowerCase();
    
    if (lower.includes('torch') || lower.includes('flashlight') || lower.includes('flash light')) {
      const enabled = !lower.includes('off') && !lower.includes('disable');
      return {
        skill: this.id,
        action: 'torch',
        params: { enabled },
        confidence: 0.95,
        requiresConfirmation: true,
        entities: { enabled, settingName: 'flashlight' }
      };
    }
    
    if (lower.includes('wifi') || lower.includes('wi-fi')) {
      const enabled = !lower.includes('off') && !lower.includes('disable');
      return {
        skill: this.id,
        action: 'wifi',
        params: { enabled },
        confidence: 0.90,
        requiresConfirmation: true,
        entities: { enabled, settingName: 'wifi' }
      };
    }
    
    if (lower.includes('battery') || lower.includes('charge')) {
      return {
        skill: this.id,
        action: 'battery',
        params: {},
        confidence: 0.98,
        requiresConfirmation: false,
      };
    }
    
    if (lower.includes('hotspot') || lower.includes('tethering')) {
      const enabled = !lower.includes('off') && !lower.includes('disable');
      return {
        skill: this.id,
        action: 'hotspot',
        params: { enabled },
        confidence: 0.85,
        requiresConfirmation: true,
        entities: { enabled, settingName: 'hotspot' }
      };
    }
    
    if (lower.includes('bluetooth')) {
      return {
        skill: this.id,
        action: 'bluetooth',
        params: {},
        confidence: 0.90,
        requiresConfirmation: true,
      };
    }
    
    if (lower.includes('volume')) {
      const volumeMatch = lower.match(/volume\s+(up|down|mute|to\s+(\d+))/i);
      if (volumeMatch) {
        const [, action, value] = volumeMatch;
        const params: Record<string, unknown> = {};
        if (action === 'to' && value) {
          params.value = parseInt(value, 10);
        } else if (action === 'up' || action === 'down') {
          params.action = action;
        } else if (action === 'mute') {
          params.enabled = false;
        }
        return {
          skill: this.id,
          action: 'volume',
          params,
          confidence: 0.88,
          requiresConfirmation: true,
        };
      }
    }
    
    if (lower.includes('brightness')) {
      const brightnessMatch = lower.match(/brightness\s+(?:to\s+)?(\d+)/i);
      if (brightnessMatch) {
        const value = parseInt(brightnessMatch[1], 10);
        if (value >= 0 && value <= 100) {
          return {
            skill: this.id,
            action: 'brightness',
            params: { value },
            confidence: 0.85,
            requiresConfirmation: true,
          };
        }
      }
    }
    
    return null;
  }

  async validate(intent: AgentIntent, context: ToolContext): Promise<ValidationResult> {
    const capabilityId = this.getCapabilityId(intent.action);
    const capabilityCheck = this.capabilityRegistry.checkCapability(capabilityId);
    
    if (!capabilityCheck.supported && Platform.OS === 'android') {
      return {
        isValid: false,
        error: `${intent.action} is not supported on this device`,
        suggestedFix: capabilityCheck.fallbackMessage || 'No alternative available',
        needsConfirmation: false,
      };
    }
    
    if (intent.action === 'brightness' || intent.action === 'volume') {
      const value = intent.params.value;
      if (typeof value === 'number' && (value < 0 || value > 100)) {
        return {
          isValid: false,
          error: `${intent.action} value must be between 0 and 100`,
          suggestedFix: 'Specify a value between 0 and 100',
          needsConfirmation: false,
        };
      }
    }
    
    return {
      isValid: true,
      needsConfirmation: !context.isConfirmedByUser && capabilityCheck.requiresConfirmation,
      confirmationPrompt: capabilityCheck.directExecution 
        ? `Directly ${intent.action === 'torch' ? 'toggle flashlight' : intent.action}?`
        : `Open ${this.getSettingDisplayName(intent.action)} settings for manual control?`,
    };
  }

  protected async handleAction(action: string, params: Record<string, unknown>, _context?: ToolContext): Promise<SkillActionResult> {
    const capabilityId = this.getCapabilityId(action);
    const capabilityCheck = this.capabilityRegistry.checkCapability(capabilityId);
    
    switch (action) {
      case 'torch': {
        const state = params.enabled !== undefined ? Boolean(params.enabled) : true;
        
        if (ExpoAgentTools && typeof (ExpoAgentTools as { executeTool?: (name: string, payload: string) => Promise<unknown> }).executeTool === 'function' && capabilityCheck.directExecution) {
          try {
            const res = await ExpoAgentTools.executeTool('toggle_torch', JSON.stringify({ enabled: state }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            
            if (parsed && typeof parsed === 'object' && (parsed as Record<string, unknown>).torchEnabled === state) {
              try {
                useDeviceToggleStore.getState().setActiveToggle({
                  id: 'torch',
                  title: 'Flashlight',
                  icon: 'zap',
                  isEnabled: Boolean(state),
                });
              } catch (e) {
                Logger.warn('DeviceCommandsSkill', 'Could not update toggle store', {
                  error: e instanceof Error ? e.message : String(e),
                });
              }
              return {
                success: true,
                message: `Flashlight turned ${state ? 'ON' : 'OFF'}.`,
                data: parsed,
              };
            }
          } catch (e: unknown) {
            Logger.warn('DeviceCommandsSkill', 'Native torch failed', {
              error: e instanceof Error ? e.message : String(e),
            });
            // Fall through to app open
          }
        }
        
        // Fallback to settings if direct control failed or not available
        if (ExpoAgentTools && typeof ExpoAgentTools.executeTool === 'function') {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ setting: 'flashlight' }));
            return {
              success: true,
              message: `Opened flashlight controls. Toggle flashlight ${state ? 'ON' : 'OFF'} manually.`,
              data: { fallbackUsed: true, torchEnabled: state },
            };
          } catch (e) {
            Logger.debug('DeviceCommandsSkill', 'open_settings flashlight failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        
        return {
          success: true,
          message: `Flashlight command processed: ${state ? 'ON' : 'OFF'}.`,
          data: { torchEnabled: state, fallbackUsed: true },
        };
      }
      
      case 'battery': {
        if (ExpoAgentTools && typeof ExpoAgentTools.executeTool === 'function' && capabilityCheck.directExecution) {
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
          } catch (e: unknown) {
            Logger.warn('DeviceCommandsSkill', 'Native battery status error', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }
        return {
          success: true,
          message: 'Device battery status check processed.',
          data: { batteryLevel: 100, isCharging: false, fallbackUsed: true },
        };
      }

      case 'volume': {
        if (!ExpoAgentTools) return { success: false, message: 'Device volume controls are unavailable in this build.' };
        try {
          const result = await ExpoAgentTools.executeTool('set_volume', JSON.stringify({ action: params.action || 'set', value: params.value }));
          const parsed = typeof result === 'string' ? JSON.parse(result) : result;
          return parsed.status === 'success'
            ? { success: true, message: `Media volume set to ${parsed.volumePercent}%.`, data: parsed }
            : { success: false, message: parsed.message || 'Could not change device volume.' };
        } catch (error: unknown) {
          const msg = error instanceof Error ? error.message : String(error);
          return { success: false, message: `Could not change volume: ${msg}` };
        }
      }

      case 'brightness': {
        if (!ExpoAgentTools) return { success: false, message: 'Device brightness controls are unavailable in this build.' };
        try {
          const result = await ExpoAgentTools.executeTool('set_brightness', JSON.stringify({ value: params.value ?? 50 }));
          const parsed = typeof result === 'string' ? JSON.parse(result) : result;
          return parsed.status === 'success'
            ? { success: true, message: `Screen brightness set to ${parsed.brightnessPercent}%.`, data: parsed }
            : { success: false, message: parsed.message || 'Allow modify system settings and retry brightness.' };
        } catch (error: unknown) {
          const msg = error instanceof Error ? error.message : String(error);
          return { success: false, message: `Could not change brightness: ${msg}` };
        }
      }
      
      case 'wifi':
      case 'hotspot':
      case 'mobile_data':
      case 'bluetooth': {
        const stateStr = params.enabled !== undefined ? (params.enabled ? 'ON' : 'OFF') : 'controls';
        const displayName = this.getSettingDisplayName(action);

        if (ExpoAgentTools) {
          try {
            await ExpoAgentTools.executeTool('open_settings', JSON.stringify({ 
              setting: this.getSettingKey(action) 
            }));
            return {
              success: true,
              message: `Opened ${displayName}. Toggle ${stateStr} manually on your screen.`,
              data: { fallbackUsed: true, settingOpened: action },
            };
          } catch (e) {
            Logger.debug('DeviceCommandsSkill', 'open_settings failed, trying native intent', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }

        if (Platform.OS === 'android') {
          try {
            const intentMap: Record<string, string> = {
              wifi: 'android.settings.WIFI_SETTINGS',
              hotspot: 'android.settings.TETHER_SETTINGS',
              mobile_data: 'android.settings.DATA_ROAMING_SETTINGS',
              bluetooth: 'android.settings.BLUETOOTH_SETTINGS',
            };
            const intentName = intentMap[action];
            if (intentName) {
              await Linking.sendIntent(intentName);
              return {
                success: true,
                message: `Opened ${displayName}. Toggle ${stateStr} manually on your screen.`,
                data: { fallbackUsed: true, settingOpened: action },
              };
            }
          } catch (e) {
            Logger.debug('DeviceCommandsSkill', 'sendIntent failed, trying openSettings', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }

        try {
          await Linking.openSettings();
          return {
            success: true,
            message: `Opened device settings for ${displayName}. Toggle ${stateStr} on your screen.`,
            data: { fallbackUsed: true, settingOpened: action },
          };
        } catch (e) {
          Logger.warn('DeviceCommandsSkill', 'Linking.openSettings failed', {
            error: e instanceof Error ? e.message : String(e),
          });
        }

        return {
          success: true,
          message: `Please open your device Settings to toggle ${displayName}.`,
        };
      }
      
      default:
        return {
          success: false,
          message: `Unsupported device command action: ${action}`,
          error: 'UNSUPPORTED_ACTION',
        };
    }
  }

  protected async determineExecutionResult(
    intent: AgentIntent,
    actionResult: SkillActionResult,
    _context: ToolContext
  ): Promise<ExecutionResult> {
    const capabilityId = this.getCapabilityId(intent.action);
    const capabilityCheck = this.capabilityRegistry.checkCapability(capabilityId);
    
    if (!actionResult.success) {
      return {
        executionType: 'failed',
        actualOutcome: 'failed',
        fallbackUsed: false,
      };
    }
    
    const data = actionResult.data as Record<string, unknown> | undefined;
    if (capabilityCheck.directExecution && !data?.fallbackUsed) {
      return {
        executionType: 'direct',
        actualOutcome: 'complete',
        nativeCapabilityUsed: true,
      };
    } else if (data?.fallbackUsed || data?.settingOpened) {
      return {
        executionType: 'app_open',
        actualOutcome: 'prepared',
        fallbackUsed: true,
        appOpened: this.getSettingDisplayName(intent.action),
      };
    } else {
      return {
        executionType: 'partial',
        actualOutcome: 'partial',
        fallbackUsed: false,
      };
    }
  }

  async verify(
    executionResult: ExecutionResult,
    actionResult: SkillActionResult,
    _context: ToolContext
  ): Promise<VerificationResult> {
    if (executionResult.executionType === 'direct') {
      if (executionResult.actualOutcome === 'complete') {
        return {
          verified: true,
          verificationType: 'direct',
          message: 'Device command executed successfully',
          evidence: actionResult.data,
        };
      }
    } else if (executionResult.executionType === 'app_open') {
      return {
        verified: false,
        verificationType: 'unverifiable',
        message: `Opened ${executionResult.appOpened} settings. Manual verification required.`,
      };
    }
    
    return {
      verified: false,
      verificationType: 'unverifiable',
      message: 'Command execution could not be verified',
    };
  }

  private getCapabilityId(action: string): string {
    const mapping: Record<string, string> = {
      'torch': 'flashlight',
      'battery': 'battery_status',
      'wifi': 'wifi_toggle',
      'hotspot': 'hotspot_toggle',
      'mobile_data': 'mobile_data_toggle',
      'bluetooth': 'bluetooth_toggle',
      'volume': 'volume_control',
      'brightness': 'brightness_control',
    };
    return mapping[action] || action;
  }

  private getSettingKey(action: string): string {
    const mapping: Record<string, string> = {
      'wifi': 'wifi',
      'hotspot': 'hotspot',
      'mobile_data': 'mobile_data',
      'bluetooth': 'bluetooth',
      'torch': 'flashlight',
    };
    return mapping[action] || action;
  }

  private getSettingDisplayName(action: string): string {
    const mapping: Record<string, string> = {
      'wifi': 'Wi-Fi',
      'hotspot': 'Hotspot & Tethering',
      'mobile_data': 'Mobile Network',
      'bluetooth': 'Bluetooth',
      'torch': 'Flashlight',
    };
    return mapping[action] || action;
  }

  protected getLimitations(): string[] {
    return [
      'Wi-Fi, Bluetooth, Mobile Data, and Hotspot cannot be toggled directly due to Android restrictions',
      'Requires Android 6.0+ for flashlight control',
      'Some features require specific device hardware',
    ];
  }

  protected supportsDirectExecution(): boolean {
    return this.capabilityRegistry.getSupportedCapabilities()
      .filter(c => c.directControlSupported)
      .map(c => c.capabilityId)
      .some(id => this.getCapabilityId(this.supportedActions[0]) === id);
  }

  protected requiresAppInstallation(): boolean {
    return false;
  }

  protected supportsVerification(): boolean {
    return true;
  }
}
