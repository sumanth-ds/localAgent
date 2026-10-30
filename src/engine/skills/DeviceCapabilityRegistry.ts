import { Platform } from 'react-native';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

export interface DeviceCapability {
  capabilityId: string;
  displayName: string;
  supported: boolean;
  permissionRequired: string[];
  androidVersionRequired?: number;
  directControlSupported: boolean;
  appRequired?: string;
  verificationMethod: 'direct' | 'indirect' | 'unverifiable';
  notes: string;
}

export interface CapabilityCheckResult {
  supported: boolean;
  directExecution: boolean;
  requiresConfirmation: boolean;
  message: string;
  fallbackAvailable: boolean;
  fallbackMessage: string;
}

export class DeviceCapabilityRegistry {
  private static instance: DeviceCapabilityRegistry | null = null;
  private capabilities: Map<string, DeviceCapability> = new Map();

  private constructor() {
    this.initializeCapabilities();
  }

  static getInstance(): DeviceCapabilityRegistry {
    if (!this.instance) {
      this.instance = new DeviceCapabilityRegistry();
    }
    return this.instance;
  }

  private initializeCapabilities(): void {
    this.capabilities.set('phone_call', {
      capabilityId: 'phone_call',
      displayName: 'Phone Calls',
      supported: Platform.OS === 'android',
      permissionRequired: ['android.permission.CALL_PHONE'],
      androidVersionRequired: 1,
      directControlSupported: true,
      verificationMethod: 'direct',
      notes: 'Direct calls when CALL_PHONE permission granted, falls back to dialer',
    });

    this.capabilities.set('sms_send', {
      capabilityId: 'sms_send',
      displayName: 'SMS Sending',
      supported: Platform.OS === 'android',
      permissionRequired: ['android.permission.SEND_SMS'],
      androidVersionRequired: 1,
      directControlSupported: true,
      verificationMethod: 'direct',
      notes: 'Direct SMS when SEND_SMS permission granted, falls back to SMS app',
    });

    this.capabilities.set('whatsapp_message', {
      capabilityId: 'whatsapp_message',
      displayName: 'WhatsApp Messages',
      supported: true,
      permissionRequired: [],
      directControlSupported: false,
      appRequired: 'com.whatsapp',
      verificationMethod: 'unverifiable',
      notes: 'Only opens WhatsApp with pre-filled message, cannot verify delivery',
    });

    this.capabilities.set('telegram_message', {
      capabilityId: 'telegram_message',
      displayName: 'Telegram Messages',
      supported: true,
      permissionRequired: [],
      directControlSupported: false,
      appRequired: 'org.telegram.messenger',
      verificationMethod: 'unverifiable',
      notes: 'Only opens Telegram with pre-filled message, cannot verify delivery',
    });

    this.capabilities.set('flashlight', {
      capabilityId: 'flashlight',
      displayName: 'Flashlight',
      supported: Platform.OS === 'android' && ExpoAgentTools !== undefined,
      permissionRequired: ['android.permission.CAMERA'],
      androidVersionRequired: 23,
      directControlSupported: true,
      verificationMethod: 'direct',
      notes: 'Direct flashlight control via CameraManager.setTorchMode()',
    });

    this.capabilities.set('wifi_toggle', {
      capabilityId: 'wifi_toggle',
      displayName: 'Wi-Fi Toggle',
      supported: false,
      permissionRequired: ['android.permission.CHANGE_WIFI_STATE'],
      androidVersionRequired: 1,
      directControlSupported: false,
      verificationMethod: 'indirect',
      notes: 'Android restricts direct Wi-Fi toggling for third-party apps. Opens Wi-Fi settings.',
    });

    this.capabilities.set('bluetooth_toggle', {
      capabilityId: 'bluetooth_toggle',
      displayName: 'Bluetooth Toggle',
      supported: false,
      permissionRequired: ['android.permission.BLUETOOTH_ADMIN'],
      androidVersionRequired: 1,
      directControlSupported: false,
      verificationMethod: 'indirect',
      notes: 'Android restricts direct Bluetooth toggling. Opens Bluetooth settings.',
    });

    this.capabilities.set('mobile_data_toggle', {
      capabilityId: 'mobile_data_toggle',
      displayName: 'Mobile Data Toggle',
      supported: false,
      permissionRequired: ['android.permission.MODIFY_PHONE_STATE'],
      androidVersionRequired: 1,
      directControlSupported: false,
      verificationMethod: 'indirect',
      notes: 'Requires system-level permissions. Opens Mobile Network settings.',
    });

    this.capabilities.set('hotspot_toggle', {
      capabilityId: 'hotspot_toggle',
      displayName: 'Hotspot Toggle',
      supported: false,
      permissionRequired: ['android.permission.ACCESS_WIFI_STATE', 'android.permission.CHANGE_WIFI_STATE'],
      androidVersionRequired: 1,
      directControlSupported: false,
      verificationMethod: 'indirect',
      notes: 'Requires system-level permissions. Opens Hotspot & Tethering settings.',
    });

    this.capabilities.set('volume_control', {
      capabilityId: 'volume_control',
      displayName: 'Volume Control',
      supported: Platform.OS === 'android',
      permissionRequired: ['android.permission.MODIFY_AUDIO_SETTINGS'],
      androidVersionRequired: 1,
      directControlSupported: true,
      verificationMethod: 'direct',
      notes: 'Direct volume control via AudioManager',
    });

    this.capabilities.set('brightness_control', {
      capabilityId: 'brightness_control',
      displayName: 'Brightness Control',
      supported: Platform.OS === 'android',
      permissionRequired: ['android.permission.WRITE_SETTINGS'],
      androidVersionRequired: 1,
      directControlSupported: true,
      verificationMethod: 'direct',
      notes: 'Direct brightness control via Settings.System',
    });

    this.capabilities.set('battery_status', {
      capabilityId: 'battery_status',
      displayName: 'Battery Status',
      supported: Platform.OS === 'android' && ExpoAgentTools !== undefined,
      permissionRequired: [],
      androidVersionRequired: 1,
      directControlSupported: true,
      verificationMethod: 'direct',
      notes: 'Direct battery status reading via BatteryManager',
    });
  }

  checkCapability(capabilityId: string): CapabilityCheckResult {
    const capability = this.capabilities.get(capabilityId);
    if (!capability) {
      return {
        supported: false,
        directExecution: false,
        requiresConfirmation: true,
        message: `Capability "${capabilityId}" not recognized`,
        fallbackAvailable: false,
        fallbackMessage: '',
      };
    }

    if (!capability.supported) {
      return {
        supported: false,
        directExecution: false,
        requiresConfirmation: false,
        message: `${capability.displayName} is not supported on this device/OS`,
        fallbackAvailable: capability.appRequired ? true : false,
        fallbackMessage: capability.appRequired 
          ? `Can open ${capability.displayName} settings`
          : 'No fallback available',
      };
    }

    if (capability.appRequired) {
      // Check if app is installed
      const appInstalled = this.checkAppInstalled(capability.appRequired);
      if (!appInstalled) {
        return {
          supported: false,
          directExecution: false,
          requiresConfirmation: false,
          message: `${capability.displayName} requires ${capability.appRequired} to be installed`,
          fallbackAvailable: false,
          fallbackMessage: '',
        };
      }
    }

    return {
      supported: true,
      directExecution: capability.directControlSupported,
      requiresConfirmation: capability.directControlSupported,
      message: capability.directControlSupported 
        ? `Direct ${capability.displayName} control is available`
        : `${capability.displayName} control requires manual action`,
      fallbackAvailable: true,
      fallbackMessage: capability.directControlSupported 
        ? 'Direct control available'
        : `Will open ${capability.displayName} for manual control`,
    };
  }

  private checkAppInstalled(packageName: string): boolean {
    // In a real implementation, we would check if the app is installed
    // For now, return true assuming common apps are installed
    const commonApps = ['com.whatsapp', 'org.telegram.messenger', 'com.google.android.youtube'];
    return commonApps.includes(packageName);
  }

  getCapabilitySummary(): Array<{
    capabilityId: string;
    displayName: string;
    status: 'direct' | 'app_open' | 'unsupported' | 'permission_required';
    message: string;
  }> {
    const summary: Array<{
      capabilityId: string;
      displayName: string;
      status: 'direct' | 'app_open' | 'unsupported' | 'permission_required';
      message: string;
    }> = [];

    for (const [id, capability] of this.capabilities) {
      const check = this.checkCapability(id);
      
      let status: 'direct' | 'app_open' | 'unsupported' | 'permission_required' = 'unsupported';
      if (check.supported && check.directExecution) {
        status = 'direct';
      } else if (check.supported && !check.directExecution) {
        status = 'app_open';
      } else if (!check.supported && capability.permissionRequired.length > 0) {
        status = 'permission_required';
      }

      summary.push({
        capabilityId: id,
        displayName: capability.displayName,
        status,
        message: check.message,
      });
    }

    return summary;
  }

  getSupportedCapabilities(): DeviceCapability[] {
    return Array.from(this.capabilities.values())
      .filter(capability => capability.supported);
  }

  getUnsupportedCapabilities(): DeviceCapability[] {
    return Array.from(this.capabilities.values())
      .filter(capability => !capability.supported);
  }
}