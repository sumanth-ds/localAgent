import ExpoVoiceService from '../../../modules/expo-voice-service/src';
import type { NativeDeviceHardwareInfo } from '../../../modules/expo-voice-service/src/ExpoVoiceService.types';

/**
 * A normalised snapshot of the hardware capabilities of the host device.
 * Used by the capability resolver and model selector to pick the best engine
 * and model for the current runtime environment.
 */
export type DeviceCapabilities = {
  /** Android API level (e.g. 33 for Android 13). */
  androidApiLevel: number;
  /** List of supported CPU ABIs in priority order (e.g. `['arm64-v8a', 'armeabi-v7a']`). */
  supportedAbis: string[];
  /** Total device RAM in megabytes. */
  totalRamMb: number;
  /** Available (free) storage in megabytes at the time of the query. */
  availableStorageMb: number;
  /** Number of logical CPU cores. */
  cpuCores: number;
  /** Device manufacturer (e.g. `'Google'`). */
  manufacturer: string;
  /** Device model name (e.g. `'Pixel 8'`). */
  model: string;
  /**
   * Whether the device supports on-device speech recognition without a
   * network connection (requires Android API ≥ 33 + language pack installed).
   */
  hasOnDeviceSpeechRecognition: boolean;
};

/**
 * Sensible capability defaults used when the native hardware-info API is
 * unavailable (e.g. running in Expo Go or on iOS).
 */
const DEFAULT_CAPABILITIES: DeviceCapabilities = {
  androidApiLevel: 28,
  supportedAbis: ['arm64-v8a'],
  totalRamMb: 4096,
  availableStorageMb: 10000,
  cpuCores: 4,
  manufacturer: 'Unknown',
  model: 'Unknown',
  hasOnDeviceSpeechRecognition: false,
};

/**
 * Queries the native `ExpoVoiceService` for device hardware information and
 * returns a normalised `DeviceCapabilities` object.
 *
 * Falls back to `DEFAULT_CAPABILITIES` when:
 * - The native module is unavailable.
 * - `getDeviceHardwareInfo` is not implemented on the current platform.
 * - The native call throws an error.
 *
 * @returns A `DeviceCapabilities` snapshot.
 */
export async function getDeviceCapabilities(): Promise<DeviceCapabilities> {
  try {
    if (!ExpoVoiceService || typeof ExpoVoiceService.getDeviceHardwareInfo !== 'function') {
      return { ...DEFAULT_CAPABILITIES };
    }
    const info = await ExpoVoiceService.getDeviceHardwareInfo!();
    return mapHardwareInfo(info);
  } catch (err) {
    console.warn('[DeviceCapabilityService] Failed to get device hardware info:', err);
    return { ...DEFAULT_CAPABILITIES };
  }
}

/**
 * Maps a raw `NativeDeviceHardwareInfo` payload (from the native module) into
 * the normalised `DeviceCapabilities` contract used by the rest of the system.
 *
 * @param info - The raw hardware info from the native module.
 * @returns     A normalised `DeviceCapabilities` object.
 */
export function mapHardwareInfo(info: NativeDeviceHardwareInfo): DeviceCapabilities {
  return {
    androidApiLevel: info.apiLevel ?? DEFAULT_CAPABILITIES.androidApiLevel,
    supportedAbis: info.supportedAbis?.length ? info.supportedAbis : DEFAULT_CAPABILITIES.supportedAbis,
    totalRamMb: info.totalRamMb ?? DEFAULT_CAPABILITIES.totalRamMb,
    availableStorageMb: info.availableStorageMb ?? DEFAULT_CAPABILITIES.availableStorageMb,
    cpuCores: info.cpuCores ?? DEFAULT_CAPABILITIES.cpuCores,
    manufacturer: info.socManufacturer || info.deviceBrand || DEFAULT_CAPABILITIES.manufacturer,
    model: info.deviceModel || DEFAULT_CAPABILITIES.model,
    // Android on-device ASR is available from API 33 onwards
    hasOnDeviceSpeechRecognition: (info.apiLevel ?? 0) >= 33,
  };
}
