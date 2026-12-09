import { Linking } from 'react-native';
import type { AppTarget, AppCapability } from '../../types/agentControl';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { Logger } from '../diagnostics/Logger';

export class AppCapabilityRegistry {
  private static instance: AppCapabilityRegistry;

  private capabilities: Map<AppTarget, AppCapability> = new Map([
    [
      'youtube',
      {
        id: 'youtube',
        displayName: 'YouTube',
        packageName: 'com.google.android.youtube',
        supportedActions: ['open', 'search', 'play', 'pause'],
        urlSchemes: ['vnd.youtube:', 'https://www.youtube.com'],
        fallbackUrl: 'https://www.youtube.com',
        requiresInstalledApp: false,
      },
    ],
    [
      'music',
      {
        id: 'music',
        displayName: 'Music',
        packageName: 'com.google.android.apps.youtube.music',
        supportedActions: ['open', 'play', 'pause', 'next'],
        urlSchemes: ['https://music.youtube.com', 'spotify:'],
        fallbackUrl: 'https://music.youtube.com',
        requiresInstalledApp: false,
      },
    ],
    [
      'google',
      {
        id: 'google',
        displayName: 'Google Search',
        packageName: 'com.google.android.googlequicksearchbox',
        supportedActions: ['open', 'search', 'query'],
        urlSchemes: ['googleapp:', 'https://www.google.com'],
        fallbackUrl: 'https://www.google.com',
        requiresInstalledApp: false,
      },
    ],
    [
      'whatsapp',
      {
        id: 'whatsapp',
        displayName: 'WhatsApp',
        packageName: 'com.whatsapp',
        supportedActions: ['open', 'find_contact', 'compose_message', 'send_message'],
        urlSchemes: ['whatsapp:'],
        fallbackUrl: 'https://wa.me',
        requiresInstalledApp: true,
      },
    ],
    [
      'telegram',
      {
        id: 'telegram',
        displayName: 'Telegram',
        packageName: 'org.telegram.messenger',
        supportedActions: ['open', 'find_contact', 'compose_message', 'send_message'],
        urlSchemes: ['tg:'],
        fallbackUrl: 'https://t.me',
        requiresInstalledApp: true,
      },
    ],
    [
      'browser',
      {
        id: 'browser',
        displayName: 'Web Browser',
        packageName: 'com.android.chrome',
        supportedActions: ['open', 'search'],
        urlSchemes: ['https:', 'http:'],
        requiresInstalledApp: false,
      },
    ],
    [
      'maps',
      {
        id: 'maps',
        displayName: 'Google Maps',
        packageName: 'com.google.android.apps.maps',
        supportedActions: ['open', 'search_location', 'navigate'],
        urlSchemes: ['geo:', 'https://maps.google.com'],
        fallbackUrl: 'https://maps.google.com',
        requiresInstalledApp: false,
      },
    ],
    [
      'phone',
      {
        id: 'phone',
        displayName: 'Phone',
        packageName: 'com.google.android.dialer',
        supportedActions: ['open', 'call'],
        urlSchemes: ['tel:'],
        requiresInstalledApp: false,
      },
    ],
    [
      'sms',
      {
        id: 'sms',
        displayName: 'Messages (SMS)',
        packageName: 'com.google.android.apps.messaging',
        supportedActions: ['open', 'compose', 'send'],
        urlSchemes: ['sms:', 'smsto:'],
        requiresInstalledApp: false,
      },
    ],
    [
      'system',
      {
        id: 'system',
        displayName: 'Device System',
        packageName: 'com.android.settings',
        supportedActions: ['open_app', 'open_settings', 'battery', 'torch'],
        urlSchemes: [],
        requiresInstalledApp: false,
      },
    ],
  ]);

  private constructor() {}

  public static getInstance(): AppCapabilityRegistry {
    if (!AppCapabilityRegistry.instance) {
      AppCapabilityRegistry.instance = new AppCapabilityRegistry();
    }
    return AppCapabilityRegistry.instance;
  }

  public getCapability(target: AppTarget): AppCapability | undefined {
    return this.capabilities.get(target);
  }

  public getAllCapabilities(): AppCapability[] {
    return Array.from(this.capabilities.values());
  }

  public async isAppInstalled(target: AppTarget): Promise<boolean> {
    const cap = this.capabilities.get(target);
    if (!cap) return false;

    // Check primary URI scheme via Linking
    if (cap.urlSchemes.length > 0) {
      try {
        const canOpen = await Linking.canOpenURL(cap.urlSchemes[0]);
        if (canOpen) return true;
      } catch (e) {
        Logger.debug('AppCapabilityRegistry', 'Linking.canOpenURL check failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    // Check package manager if native tools module is available
    if (ExpoAgentTools && cap.packageName) {
      try {
        const resultJson = await ExpoAgentTools.executeTool('is_app_installed', JSON.stringify({ packageName: cap.packageName }));
        const parsed = JSON.parse(resultJson);
        if (parsed.isInstalled !== undefined) {
          return !!parsed.isInstalled;
        }
      } catch (e) {
        Logger.debug('AppCapabilityRegistry', 'ExpoAgentTools is_app_installed check failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return !cap.requiresInstalledApp;
  }
}
