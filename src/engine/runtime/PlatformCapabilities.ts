import { Platform } from 'react-native';

export type SupportedPlatform = 'android' | 'ios' | 'web' | 'unknown';

export type PlatformCapabilityKey =
  | 'overlayAssistant'
  | 'apkSelfUpdate'
  | 'directSms'
  | 'messageSheet'
  | 'systemToggles'
  | 'localInference'
  | 'nativeVoiceService'
  | 'backgroundDownloads'
  | 'calendarAccess'
  | 'contactsAccess'
  | 'multimodalVision'
  | 'audioScribe';

export type PlatformCapabilitiesMap = Record<PlatformCapabilityKey, boolean>;

export const UNSUPPORTED_ON_PLATFORM = 'UNSUPPORTED_ON_PLATFORM' as const;

export interface PlatformCapabilityOptions {
  platform?: SupportedPlatform;
  iosNativeModulesReady?: {
    localInference?: boolean;
    nativeVoiceService?: boolean;
    backgroundDownloads?: boolean;
    calendarAccess?: boolean;
    contactsAccess?: boolean;
  };
  multimodalReady?: {
    vision?: boolean;
    audioScribe?: boolean;
  };
}

export type PlatformGuardFailure = {
  ok: false;
  code: typeof UNSUPPORTED_ON_PLATFORM;
  platform: SupportedPlatform;
  capability: PlatformCapabilityKey;
  message: string;
};

export type PlatformGuardResult = { ok: true } | PlatformGuardFailure;

export function resolveCurrentPlatform(override?: SupportedPlatform): SupportedPlatform {
  if (override) {
    return override;
  }
  if (Platform.OS === 'android' || Platform.OS === 'ios' || Platform.OS === 'web') {
    return Platform.OS;
  }
  return 'unknown';
}

export function getPlatformCapabilities(
  options: PlatformCapabilityOptions = {}
): PlatformCapabilitiesMap {
  const platform = resolveCurrentPlatform(options.platform);
  const iosReady = options.iosNativeModulesReady ?? {};
  const multimodal = options.multimodalReady ?? {};

  if (platform === 'android') {
    return {
      overlayAssistant: true,
      apkSelfUpdate: true,
      directSms: true,
      messageSheet: true,
      systemToggles: true,
      localInference: true,
      nativeVoiceService: true,
      backgroundDownloads: true,
      calendarAccess: true,
      contactsAccess: true,
      multimodalVision: Boolean(multimodal.vision),
      audioScribe: Boolean(multimodal.audioScribe),
    };
  }

  if (platform === 'ios') {
    return {
      overlayAssistant: false,
      apkSelfUpdate: false,
      directSms: false,
      messageSheet: true,
      systemToggles: false,
      localInference: Boolean(iosReady.localInference),
      nativeVoiceService: Boolean(iosReady.nativeVoiceService),
      backgroundDownloads: Boolean(iosReady.backgroundDownloads),
      calendarAccess: Boolean(iosReady.calendarAccess),
      contactsAccess: Boolean(iosReady.contactsAccess),
      multimodalVision: Boolean(multimodal.vision),
      audioScribe: Boolean(multimodal.audioScribe),
    };
  }

  return {
    overlayAssistant: false,
    apkSelfUpdate: false,
    directSms: false,
    messageSheet: false,
    systemToggles: false,
    localInference: false,
    nativeVoiceService: false,
    backgroundDownloads: false,
    calendarAccess: false,
    contactsAccess: false,
    multimodalVision: false,
    audioScribe: false,
  };
}

export function isCapabilitySupported(
  capability: PlatformCapabilityKey,
  options: PlatformCapabilityOptions = {}
): boolean {
  return getPlatformCapabilities(options)[capability];
}

export function guardPlatformCapability(
  capability: PlatformCapabilityKey,
  options: PlatformCapabilityOptions = {}
): PlatformGuardResult {
  const platform = resolveCurrentPlatform(options.platform);
  if (isCapabilitySupported(capability, { ...options, platform })) {
    return { ok: true };
  }

  return {
    ok: false,
    code: UNSUPPORTED_ON_PLATFORM,
    platform,
    capability,
    message: `Capability "${capability}" is not supported on platform "${platform}".`,
  };
}
