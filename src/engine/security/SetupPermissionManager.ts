import { NativeModules, Platform } from 'react-native';
import { ensureAndroidPermissions } from './AndroidPermissionManager';
import { SpeechModelRepository } from '../../speech/models/SpeechModelRepository';
import { SpeechModelCatalog } from '../../speech/models/SpeechModelCatalog';

export type SetupCapabilityId =
  | 'overlay'
  | 'microphone'
  | 'notifications'
  | 'accessibility'
  | 'battery'
  | 'ime'
  | 'stt_model';

export type CapabilityStatus =
  | 'granted'
  | 'denied'
  | 'permanently_denied'
  | 'not_configured'
  | 'not_applicable';

export interface NativeSetupStatus {
  microphone: boolean;
  notifications: boolean;
  overlay: boolean;
  accessibility: boolean;
  imeEnabled: boolean;
  imeSelected: boolean;
  batteryUnrestricted: boolean;
  sdkInt: number;
}

export interface SetupCapabilityItem {
  id: SetupCapabilityId;
  name: string;
  androidCapability: string;
  purpose: string;
  dependsOnFeature: string;
  disclosure?: string;
  requiredForGlobalOrb: boolean;
  status: CapabilityStatus;
  actionLabel: string;
}

export interface FeatureReadinessMatrix {
  floatingAssistant: boolean;
  voiceRecording: boolean;
  activeRecordingNotification: boolean;
  accessibilityInsertion: boolean;
  imeInsertion: boolean;
  offlineTranscription: boolean;
  backgroundPersistence: boolean;
}

interface DictationSetupBridge {
  getSetupStatus?: () => Promise<NativeSetupStatus>;
  requestOverlayPermission?: () => Promise<boolean>;
  requestAccessibilityPermission?: () => Promise<boolean>;
  requestImeSetup?: () => Promise<boolean>;
  requestBatteryOptimizationExemption?: () => Promise<boolean>;
  openAppSettings?: () => Promise<boolean>;
  startGlobalAssistantService?: () => Promise<boolean>;
  testGlobalAssistant?: () => Promise<boolean>;
}

const permanentlyDeniedCache = new Set<SetupCapabilityId>();

function getDictationBridge(): DictationSetupBridge | null {
  return (NativeModules.DictationNativeModule as DictationSetupBridge | undefined) ?? null;
}

export class SetupPermissionManager {
  private static instance: SetupPermissionManager | null = null;
  private speechRepo = new SpeechModelRepository();
  private speechCatalog = new SpeechModelCatalog();

  static getInstance(): SetupPermissionManager {
    if (!this.instance) {
      this.instance = new SetupPermissionManager();
    }
    return this.instance;
  }

  async getNativeStatus(): Promise<NativeSetupStatus> {
    const bridge = getDictationBridge();
    if (Platform.OS !== 'android' || !bridge?.getSetupStatus) {
      return {
        microphone: false,
        notifications: false,
        overlay: false,
        accessibility: false,
        imeEnabled: false,
        imeSelected: false,
        batteryUnrestricted: false,
        sdkInt: typeof Platform.Version === 'number' ? Platform.Version : 33,
      };
    }
    try {
      return await bridge.getSetupStatus();
    } catch {
      return {
        microphone: false,
        notifications: false,
        overlay: false,
        accessibility: false,
        imeEnabled: false,
        imeSelected: false,
        batteryUnrestricted: false,
        sdkInt: typeof Platform.Version === 'number' ? Platform.Version : 33,
      };
    }
  }

  isOfflineSttModelReady(): boolean {
    const models = this.speechCatalog.getAll();
    return models.some((m) => this.speechRepo.getState(m.id) === 'READY');
  }

  async checkAllCapabilities(): Promise<{
    nativeStatus: NativeSetupStatus;
    capabilities: SetupCapabilityItem[];
    readiness: FeatureReadinessMatrix;
  }> {
    const nativeStatus = await this.getNativeStatus();
    const sttReady = this.isOfflineSttModelReady();

    if (nativeStatus.microphone) permanentlyDeniedCache.delete('microphone');
    if (nativeStatus.notifications) permanentlyDeniedCache.delete('notifications');

    const notifStatus: CapabilityStatus =
      nativeStatus.sdkInt < 33
        ? 'not_applicable'
        : nativeStatus.notifications
          ? 'granted'
          : permanentlyDeniedCache.has('notifications')
            ? 'permanently_denied'
            : 'denied';

    const micStatus: CapabilityStatus = nativeStatus.microphone
      ? 'granted'
      : permanentlyDeniedCache.has('microphone')
        ? 'permanently_denied'
        : 'denied';

    const capabilities: SetupCapabilityItem[] = [
      {
        id: 'overlay',
        name: 'Display Over Other Apps',
        androidCapability: 'SYSTEM_ALERT_WINDOW',
        purpose:
          'Shows the floating Kyvanta Global Assistant orb and dictation mic across all apps without leaving what you are doing.',
        dependsOnFeature: 'Floating Assistant Orb & Dictation Mic',
        requiredForGlobalOrb: true,
        status: nativeStatus.overlay ? 'granted' : 'not_configured',
        actionLabel: nativeStatus.overlay ? 'Enabled' : 'Enable Floating Assistant',
      },
      {
        id: 'microphone',
        name: 'Microphone Access',
        androidCapability: 'RECORD_AUDIO',
        purpose:
          'Captures your voice locally when you tap the orb or mic button. Recording never starts automatically without your action.',
        dependsOnFeature: 'Voice Commands & Dictation',
        requiredForGlobalOrb: true,
        status: micStatus,
        actionLabel:
          micStatus === 'granted'
            ? 'Granted'
            : micStatus === 'permanently_denied'
              ? 'Open App Settings'
              : 'Enable Microphone',
      },
      {
        id: 'notifications',
        name: 'Notifications',
        androidCapability: 'POST_NOTIFICATIONS',
        purpose:
          'Displays active microphone recording status and keeps the Global Assistant background service visible as required by Android.',
        dependsOnFeature: 'Active Recording & Background Status',
        requiredForGlobalOrb: false,
        status: notifStatus,
        actionLabel:
          notifStatus === 'not_applicable'
            ? 'Not Needed'
            : notifStatus === 'granted'
              ? 'Granted'
              : notifStatus === 'permanently_denied'
                ? 'Open App Settings'
                : 'Enable Notifications',
      },
      {
        id: 'accessibility',
        name: 'Accessibility Service',
        androidCapability: 'AccessibilityService',
        purpose:
          'Allows Kyvanta to perform hands-free UI actions (open apps, tap buttons, scroll) and insert dictation at your cursor.',
        dependsOnFeature: 'Cross-App UI Automation & Text Insertion',
        disclosure:
          'Privacy note: Accessibility can observe active UI controls. Kyvanta only inspects focused non-password fields or executes your explicit voice command, and never collects screen content.',
        requiredForGlobalOrb: false,
        status: nativeStatus.accessibility ? 'granted' : 'not_configured',
        actionLabel: nativeStatus.accessibility ? 'Enabled' : 'Configure Accessibility',
      },
      {
        id: 'battery',
        name: 'Unrestricted Background Activity',
        androidCapability: 'IGNORE_BATTERY_OPTIMIZATIONS',
        purpose:
          'Prevents Android from closing the floating Global Assistant orb when Kyvanta is swiped away or idle in the background.',
        dependsOnFeature: 'Always-On Global Orb When App Is Closed',
        requiredForGlobalOrb: false,
        status: nativeStatus.batteryUnrestricted ? 'granted' : 'not_configured',
        actionLabel: nativeStatus.batteryUnrestricted ? 'Unrestricted' : 'Allow Background Activity',
      },
      {
        id: 'ime',
        name: 'Kyvanta Keyboard (Optional)',
        androidCapability: 'InputMethodService',
        purpose:
          'Optional alternative keyboard for direct cursor-preserving dictation if you prefer an IME over Accessibility insertion.',
        dependsOnFeature: 'IME-Based Dictation Insertion',
        requiredForGlobalOrb: false,
        status:
          nativeStatus.imeEnabled && nativeStatus.imeSelected
            ? 'granted'
            : 'not_configured',
        actionLabel:
          nativeStatus.imeEnabled && nativeStatus.imeSelected
            ? 'Active'
            : 'Configure Keyboard',
      },
    ];

    const readiness: FeatureReadinessMatrix = {
      floatingAssistant: nativeStatus.overlay,
      voiceRecording: nativeStatus.microphone,
      activeRecordingNotification: nativeStatus.sdkInt < 33 || nativeStatus.notifications,
      accessibilityInsertion: nativeStatus.accessibility,
      imeInsertion: nativeStatus.imeEnabled && nativeStatus.imeSelected,
      offlineTranscription: sttReady,
      backgroundPersistence: nativeStatus.overlay && nativeStatus.batteryUnrestricted,
    };

    return { nativeStatus, capabilities, readiness };
  }

  async requestCapability(id: SetupCapabilityId): Promise<boolean> {
    const bridge = getDictationBridge();
    if (Platform.OS !== 'android') return false;

    switch (id) {
      case 'overlay': {
        if (!bridge?.requestOverlayPermission) return false;
        const granted = await bridge.requestOverlayPermission();
        if (granted) {
          await bridge.startGlobalAssistantService?.().catch(() => false);
        }
        return granted;
      }
      case 'microphone': {
        if (permanentlyDeniedCache.has('microphone')) {
          await bridge?.openAppSettings?.();
          return false;
        }
        const res = await ensureAndroidPermissions(['android.permission.RECORD_AUDIO']);
        if (!res.granted) {
          permanentlyDeniedCache.add('microphone');
        } else {
          permanentlyDeniedCache.delete('microphone');
        }
        return res.granted;
      }
      case 'notifications': {
        const status = await this.getNativeStatus();
        if (status.sdkInt < 33) return true;
        if (permanentlyDeniedCache.has('notifications')) {
          await bridge?.openAppSettings?.();
          return false;
        }
        const res = await ensureAndroidPermissions(['android.permission.POST_NOTIFICATIONS']);
        if (!res.granted) {
          permanentlyDeniedCache.add('notifications');
        } else {
          permanentlyDeniedCache.delete('notifications');
        }
        return res.granted;
      }
      case 'accessibility':
        await bridge?.requestAccessibilityPermission?.();
        return false;
      case 'battery':
        return (await bridge?.requestBatteryOptimizationExemption?.()) ?? false;
      case 'ime':
        await bridge?.requestImeSetup?.();
        return false;
      default:
        return false;
    }
  }

  async activateGlobalAssistantIfReady(): Promise<boolean> {
    const bridge = getDictationBridge();
    return (await bridge?.startGlobalAssistantService?.()) ?? false;
  }

  async testGlobalAssistant(): Promise<boolean> {
    const bridge = getDictationBridge();
    return (await bridge?.testGlobalAssistant?.()) ?? false;
  }
}
