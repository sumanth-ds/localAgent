import { NativeModules, NativeEventEmitter } from 'react-native';
import type {
  ConversationState,
  AudioEngineState,
  VoiceSessionSnapshot,
  TriggerCapability,
  SpeechEngineInfo,
} from '../../types/voiceSession';
import { Logger } from '../diagnostics/Logger';

interface NativeVoiceModuleContract {
  getTriggerCapabilities?: () => Promise<TriggerCapability[]>;
  startSession?: (continuous?: boolean) => Promise<string | boolean>;
  startNativeVoiceSession?: (continuous?: boolean, triggerSource?: string) => Promise<string | null>;
  stopSession?: (reason?: string) => Promise<boolean>;
  stopNativeVoiceSession?: (reason?: string) => Promise<boolean>;
  interrupt?: () => Promise<boolean>;
  muteInput?: (muted: boolean) => Promise<boolean>;
  getNativeVoiceSessionSnapshot?: () => Promise<VoiceSessionSnapshot>;
  setNativeWaitingForConfirmation?: (transactionId: string) => Promise<boolean>;
  clearNativeConfirmation?: () => Promise<boolean>;
  getAvailableSpeechEngines?: () => Promise<SpeechEngineInfo[]>;
  getState?: () => Promise<unknown>;
  [key: string]: unknown;
}

interface NativeEventEmitterContract {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  addListener: (event: string, listener: (...args: any[]) => void) => { remove: () => void };
}

let VoiceService: NativeVoiceModuleContract | null = null;
let eventEmitter: NativeEventEmitterContract | null = null;

try {
  if (NativeModules?.VoiceNativeModule) {
    VoiceService = NativeModules.VoiceNativeModule;
    eventEmitter = new NativeEventEmitter(NativeModules.VoiceNativeModule);
  } else {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ExpoVoiceModule = require('../../../modules/expo-voice-service/src');
    VoiceService = ExpoVoiceModule.default;
    eventEmitter = ExpoVoiceModule.eventEmitter;
  }
} catch (e) {
  Logger.debug('VoiceSessionBridge', 'Native voice module unavailable', {
    error: e instanceof Error ? e.message : String(e),
  });
  VoiceService = null;
  eventEmitter = null;
}

export interface Subscription {
  remove: () => void;
}

export class VoiceSessionBridge {
  private static instance: VoiceSessionBridge;

  static getInstance(): VoiceSessionBridge {
    if (!VoiceSessionBridge.instance) {
      VoiceSessionBridge.instance = new VoiceSessionBridge();
    }
    return VoiceSessionBridge.instance;
  }

  async getTriggerCapabilities(): Promise<TriggerCapability[]> {
    if (!VoiceService?.getTriggerCapabilities) {
      return [
        {
          id: 'in_app_ptt',
          name: 'In-App Push-to-Talk',
          available: true,
          requiresUserSetup: false,
          description: 'Tap microphone orb in application UI.',
        },
      ];
    }
    try {
      return await VoiceService.getTriggerCapabilities();
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'getTriggerCapabilities failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return [];
    }
  }

  async startNativeSession(continuous = true, triggerSource = 'MANUAL'): Promise<string | null> {
    if (VoiceService?.startSession) {
      try {
        const res = await VoiceService.startSession(continuous);
        return typeof res === 'string' ? res : (res ? 'session-' + Date.now() : null);
      } catch (e) {
        Logger.debug('VoiceSessionBridge', 'VoiceService.startSession threw; falling back', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    if (!VoiceService?.startNativeVoiceSession) {
      return 'session-' + Date.now();
    }
    try {
      return await VoiceService.startNativeVoiceSession(continuous, triggerSource);
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'startNativeVoiceSession failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return null;
    }
  }

  async stopNativeSession(reason = 'User requested stop'): Promise<boolean> {
    if (VoiceService?.stopSession) {
      try {
        return await VoiceService.stopSession(reason);
      } catch (e) {
        Logger.debug('VoiceSessionBridge', 'VoiceService.stopSession threw; falling back', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    if (!VoiceService?.stopNativeVoiceSession) {
      return true;
    }
    try {
      return await VoiceService.stopNativeVoiceSession(reason);
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'stopNativeVoiceSession failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  async interrupt(): Promise<boolean> {
    if (VoiceService?.interrupt) {
      try {
        return await VoiceService.interrupt();
      } catch (e) {
        Logger.debug('VoiceSessionBridge', 'VoiceService.interrupt failed', {
          error: e instanceof Error ? e.message : String(e),
        });
        return false;
      }
    }
    return true;
  }

  async getSnapshot(): Promise<VoiceSessionSnapshot | null> {
    if (!VoiceService?.getNativeVoiceSessionSnapshot) {
      return null;
    }
    try {
      return await VoiceService.getNativeVoiceSessionSnapshot();
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'getNativeVoiceSessionSnapshot failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return null;
    }
  }

  async setWaitingForConfirmation(transactionId: string): Promise<boolean> {
    if (!VoiceService?.setNativeWaitingForConfirmation) return true;
    try {
      return await VoiceService.setNativeWaitingForConfirmation(transactionId);
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'setNativeWaitingForConfirmation failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  async clearConfirmation(): Promise<boolean> {
    if (!VoiceService?.clearNativeConfirmation) return true;
    try {
      return await VoiceService.clearNativeConfirmation();
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'clearNativeConfirmation failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  async getAvailableSpeechEngines(): Promise<SpeechEngineInfo[]> {
    if (!VoiceService?.getAvailableSpeechEngines) return [];
    try {
      return await VoiceService.getAvailableSpeechEngines();
    } catch (e) {
      Logger.debug('VoiceSessionBridge', 'getAvailableSpeechEngines failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      return [];
    }
  }

  onConversationStateChanged(
    callback: (event: { sessionId: string; previousState: ConversationState; currentState: ConversationState; reason: string }) => void
  ): Subscription | null {
    if (!eventEmitter) return null;
    return eventEmitter.addListener('onConversationStateChanged', callback);
  }

  onAudioEngineStateChanged(
    callback: (event: { sessionId: string; previousState: AudioEngineState; currentState: AudioEngineState }) => void
  ): Subscription | null {
    if (!eventEmitter) return null;
    return eventEmitter.addListener('onAudioEngineStateChanged', callback);
  }

  onBargeInTriggered(
    callback: (event: { sessionId: string }) => void
  ): Subscription | null {
    if (!eventEmitter) return null;
    return eventEmitter.addListener('onBargeInTriggered', callback);
  }
}
