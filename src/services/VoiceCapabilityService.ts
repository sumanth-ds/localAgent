import { Platform } from 'react-native';
import { Logger } from '../engine/diagnostics/Logger';

export interface VoiceOverlayDiagnostics {
  overlayPermissionGranted: boolean;
  overlayVisible: boolean;
  recordAudioGranted: boolean;
  postNotificationsGranted: boolean;
  appInForeground: boolean;
}

export interface MicCaptureAuthorizationResult {
  success: boolean;
  sessionId?: string;
  usedTrampoline?: boolean;
  errorCode?: string;
  reason?: string;
}

interface NativeVoiceServiceBridge {
  getOverlayDiagnostics?: () => Promise<VoiceOverlayDiagnostics>;
  requestOverlayPermission?: () => Promise<boolean>;
  showFloatingIcon?: () => Promise<boolean>;
  hideFloatingIcon?: () => Promise<boolean>;
  updateFloatingIconState?: (state: string) => Promise<boolean>;
  startAuthorizedVoiceCapture?: (sessionId: string) => Promise<MicCaptureAuthorizationResult>;
  stopVoiceCapture?: () => Promise<boolean>;
  addListener?: (event: string, listener: (payload: Record<string, unknown>) => void) => { remove: () => void };
}

function resolveNativeVoiceService(): NativeVoiceServiceBridge | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../modules/expo-voice-service/src');
    return (mod.default || mod) as NativeVoiceServiceBridge;
  } catch {
    return null;
  }
}

/**
 * Progressive capability and permission diagnostics for floating-icon voice capture.
 */
export class VoiceCapabilityService {
  private static instance: VoiceCapabilityService | null = null;
  private bridgeOverride: NativeVoiceServiceBridge | null = null;

  constructor(bridge?: NativeVoiceServiceBridge) {
    this.bridgeOverride = bridge ?? null;
  }

  static getInstance(): VoiceCapabilityService {
    if (!this.instance) {
      this.instance = new VoiceCapabilityService();
    }
    return this.instance;
  }

  private getBridge(): NativeVoiceServiceBridge | null {
    return this.bridgeOverride ?? resolveNativeVoiceService();
  }

  async getDiagnostics(): Promise<VoiceOverlayDiagnostics> {
    const bridge = this.getBridge();
    if (Platform.OS !== 'android' || !bridge?.getOverlayDiagnostics) {
      return {
        overlayPermissionGranted: false,
        overlayVisible: false,
        recordAudioGranted: false,
        postNotificationsGranted: false,
        appInForeground: true,
      };
    }
    try {
      return await bridge.getOverlayDiagnostics();
    } catch (e) {
      Logger.warn('VoiceCapabilityService', 'Failed to read overlay diagnostics', {
        error: e instanceof Error ? e.message : String(e),
      });
      return {
        overlayPermissionGranted: false,
        overlayVisible: false,
        recordAudioGranted: false,
        postNotificationsGranted: false,
        appInForeground: false,
      };
    }
  }

  async requestOverlayPermission(): Promise<boolean> {
    const bridge = this.getBridge();
    if (!bridge?.requestOverlayPermission) return false;
    return bridge.requestOverlayPermission();
  }

  async authorizeCaptureStart(sessionId: string): Promise<MicCaptureAuthorizationResult> {
    const bridge = this.getBridge();
    if (!bridge?.startAuthorizedVoiceCapture) {
      return {
        success: false,
        errorCode: 'NATIVE_MODULE_UNAVAILABLE',
        reason: 'Native voice service is unavailable in this environment.',
      };
    }
    return bridge.startAuthorizedVoiceCapture(sessionId);
  }
}
