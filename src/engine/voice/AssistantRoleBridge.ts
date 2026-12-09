import { NativeModules } from 'react-native';
import { Logger } from '../diagnostics/Logger';

const AssistantRoleModule = NativeModules?.AssistantRoleModule;

const isNodeTestEnv =
  typeof process !== 'undefined' &&
  Boolean(process.versions?.node) &&
  !process.env.REACT_NATIVE_RUN;

interface VoiceServiceAssistantHelper {
  isDefaultVoiceAssistant?: () => boolean;
  requestAssistantRole?: () => Promise<boolean>;
  openVoiceAssistantSettings?: () => Promise<boolean>;
}

function resolveVoiceService(): VoiceServiceAssistantHelper | null {
  if (isNodeTestEnv) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../modules/expo-voice-service/src');
    return (mod.default || mod) as VoiceServiceAssistantHelper;
  } catch (e) {
    Logger.debug('AssistantRoleBridge', 'expo-voice-service not available', {
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

export interface AssistantRoleStatus {
  isAvailable: boolean;
  isHeld: boolean;
}

/**
 * TypeScript Bridge for Android Assistant Role management (Phase 5).
 * Encapsulates NativeModules.AssistantRoleModule with fallback to ExpoVoiceService.
 */
export class AssistantRoleBridge {
  private static instance: AssistantRoleBridge | null = null;

  static getInstance(): AssistantRoleBridge {
    if (!this.instance) {
      this.instance = new AssistantRoleBridge();
    }
    return this.instance;
  }

  async isAssistantRoleAvailable(): Promise<boolean> {
    if (AssistantRoleModule?.isAssistantRoleAvailable) {
      try {
        return await AssistantRoleModule.isAssistantRoleAvailable();
      } catch (e) {
        Logger.debug('AssistantRoleBridge', 'Native isAssistantRoleAvailable threw', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return true; // Mock / fallback
  }

  async isAssistantRoleHeld(): Promise<boolean> {
    if (AssistantRoleModule?.isAssistantRoleHeld) {
      try {
        return await AssistantRoleModule.isAssistantRoleHeld();
      } catch (e) {
        Logger.debug('AssistantRoleBridge', 'Native isAssistantRoleHeld threw', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    const voiceService = resolveVoiceService();
    try {
      return Boolean(voiceService?.isDefaultVoiceAssistant?.());
    } catch (e) {
      Logger.debug('AssistantRoleBridge', 'voiceService.isDefaultVoiceAssistant threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  async requestAssistantRole(): Promise<boolean> {
    if (AssistantRoleModule?.requestAssistantRole) {
      try {
        const res = await AssistantRoleModule.requestAssistantRole();
        if (res) return true;
      } catch (e) {
        Logger.debug('AssistantRoleBridge', 'Native requestAssistantRole threw', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    const voiceService = resolveVoiceService();
    try {
      const res = await voiceService?.requestAssistantRole?.();
      return Boolean(res);
    } catch (e) {
      Logger.debug('AssistantRoleBridge', 'voiceService.requestAssistantRole threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  async openAssistantSettings(): Promise<boolean> {
    if (AssistantRoleModule?.openAssistantSettings) {
      try {
        const opened = await AssistantRoleModule.openAssistantSettings();
        if (opened) return true;
      } catch (e) {
        Logger.debug('AssistantRoleBridge', 'Native openAssistantSettings threw', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    const voiceService = resolveVoiceService();
    try {
      const opened = await voiceService?.openVoiceAssistantSettings?.();
      return Boolean(opened);
    } catch (e) {
      Logger.debug('AssistantRoleBridge', 'voiceService.openVoiceAssistantSettings threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  async getRoleStatus(): Promise<AssistantRoleStatus> {
    const isAvailable = await this.isAssistantRoleAvailable();
    const isHeld = await this.isAssistantRoleHeld();
    return { isAvailable, isHeld };
  }
}
