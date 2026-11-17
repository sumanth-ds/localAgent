import { Platform } from 'react-native';
import ExpoVoiceService from '../../../modules/expo-voice-service/src';
import type { NativeRuntimeConditions, NativeDeviceHardwareInfo } from '../../../modules/expo-voice-service/src/ExpoVoiceService.types';
import type { RuntimeExecutionConditions } from './RuntimeWorkloadPolicy';

export interface DeviceHardwareProfile {
  osVersion: string;
  cpuArchitecture: string;
  cpuFeatures: string[];
  cpuCores: number | null;
  socModel: string | null;
  deviceBrand: string | null;
  deviceModel: string | null;
  physicalGpuName: string | null;
  totalRamMb: number | null;
  availableRamMb: number | null;
  storageTotalMb: number | null;
  storageAvailableMb: number | null;
  hardwareAcceleration: string | null;
  isLowMemoryDevice: boolean;
  recommendedHardwareTier: 'LOW' | 'MID' | 'HIGH';
  maxContextTokens: number;
}

export class DeviceCapabilityService {
  private static cachedProfile: DeviceHardwareProfile | null = null;
  private static initPromise: Promise<DeviceHardwareProfile> | null = null;

  static async fetchRuntimeConditions(): Promise<RuntimeExecutionConditions> {
    if (!ExpoVoiceService?.getRuntimeConditions) {
      return {
        thermalStatus: 'UNKNOWN',
        batteryPercent: null,
        isCharging: null,
        isPowerSaveMode: null,
      };
    }

    try {
      const info: NativeRuntimeConditions = await ExpoVoiceService.getRuntimeConditions();
      const validThermalStatuses = [
        'UNKNOWN',
        'NORMAL',
        'LIGHT',
        'MODERATE',
        'SEVERE',
        'CRITICAL',
        'EMERGENCY',
        'SHUTDOWN',
      ] as const;
      return {
        thermalStatus: validThermalStatuses.includes(info.thermalStatus ?? 'UNKNOWN')
          ? info.thermalStatus ?? 'UNKNOWN'
          : 'UNKNOWN',
        batteryPercent:
          typeof info.batteryPercent === 'number' &&
          info.batteryPercent >= 0 &&
          info.batteryPercent <= 100
            ? info.batteryPercent
            : null,
        isCharging: typeof info.isCharging === 'boolean' ? info.isCharging : null,
        isPowerSaveMode:
          typeof info.isPowerSaveMode === 'boolean' ? info.isPowerSaveMode : null,
      };
    } catch (error) {
      console.warn('[DeviceCapabilityService] Could not query runtime power conditions:', error);
      return {
        thermalStatus: 'UNKNOWN',
        batteryPercent: null,
        isCharging: null,
        isPowerSaveMode: null,
      };
    }
  }

  /**
   * Fetches real, dynamic system hardware metrics directly from native Android APIs.
   * If any value cannot be determined from the device, it returns null without fake fallbacks.
   */
  static async fetchHardwareProfile(): Promise<DeviceHardwareProfile> {
    if (this.cachedProfile) return this.cachedProfile;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      let realInfo: NativeDeviceHardwareInfo | null = null;
      try {
        if (ExpoVoiceService?.getDeviceHardwareInfo) {
          realInfo = await ExpoVoiceService.getDeviceHardwareInfo();
        }
      } catch (e) {
        console.warn('[DeviceCapabilityService] Could not query native hardware info:', e);
      }

      const totalRam =
        typeof realInfo?.totalRamMb === 'number' && realInfo.totalRamMb > 0
          ? realInfo.totalRamMb
          : null;
      const availRam =
        typeof realInfo?.availableRamMb === 'number' && realInfo.availableRamMb > 0
          ? realInfo.availableRamMb
          : null;
      const totalStorage =
        typeof realInfo?.totalStorageMb === 'number' && realInfo.totalStorageMb > 0
          ? realInfo.totalStorageMb
          : null;
      const availStorage =
        typeof realInfo?.availableStorageMb === 'number' && realInfo.availableStorageMb > 0
          ? realInfo.availableStorageMb
          : null;
      const cpuCores =
        typeof realInfo?.cpuCores === 'number' && realInfo.cpuCores > 0
          ? realInfo.cpuCores
          : null;
      const cpuArch = realInfo?.cpuArchitecture || null;
      const cpuFeatures = Array.isArray(realInfo?.cpuFeatures)
        ? realInfo.cpuFeatures.filter((feature: unknown): feature is string => typeof feature === 'string')
        : [];

      let soc: string | null = null;
      if (realInfo?.socModel && realInfo.socModel !== 'unknown' && realInfo.socModel !== '') {
        soc = `${realInfo.socManufacturer ? `${realInfo.socManufacturer} ` : ''}${realInfo.socModel}`;
      }

      const brand =
        realInfo?.deviceBrand && realInfo.deviceBrand !== 'unknown'
          ? realInfo.deviceBrand
          : null;
      const model =
        realInfo?.deviceModel && realInfo.deviceModel !== 'unknown'
          ? realInfo.deviceModel
          : null;
      const physicalGpuName =
        typeof realInfo?.physicalGpuName === 'string' && realInfo.physicalGpuName.trim()
          ? realInfo.physicalGpuName.trim()
          : null;
      const osVersion =
        realInfo?.osVersion ||
        (Platform.OS === 'android' ? `Android ${Platform.Version}` : `${Platform.OS}`);
      const isLowMemory = Boolean(
        realInfo?.isLowMemory || (totalRam !== null && totalRam < 3000)
      );

      let tier: 'LOW' | 'MID' | 'HIGH' = 'MID';
      let maxContextTokens = 2048;
      if (totalRam !== null) {
        if (totalRam < 3000) {
          tier = 'LOW';
          maxContextTokens = 1024;
        } else if (totalRam >= 6000) {
          tier = 'HIGH';
          maxContextTokens = 4096;
        }
      }

      const profile: DeviceHardwareProfile = {
        osVersion,
        cpuArchitecture: cpuArch || '-',
        cpuFeatures,
        cpuCores,
        socModel: soc,
        deviceBrand: brand,
        deviceModel: model,
        physicalGpuName,
        totalRamMb: totalRam,
        availableRamMb: availRam,
        storageTotalMb: totalStorage,
        storageAvailableMb: availStorage,
        hardwareAcceleration: null,
        isLowMemoryDevice: isLowMemory,
        recommendedHardwareTier: tier,
        maxContextTokens,
      };

      this.cachedProfile = profile;
      return profile;
    })();

    return this.initPromise;
  }

  /**
   * Synchronous accessor returning cached profile or initial state with real empty values.
   */
  static getHardwareProfile(): DeviceHardwareProfile {
    if (this.cachedProfile) return this.cachedProfile;
    void this.fetchHardwareProfile();
    return {
      osVersion: Platform.OS === 'android' ? `Android ${Platform.Version}` : `${Platform.OS}`,
      cpuArchitecture: '-',
      cpuFeatures: [],
      cpuCores: null,
      socModel: null,
      deviceBrand: null,
      deviceModel: null,
      physicalGpuName: null,
      totalRamMb: null,
      availableRamMb: null,
      storageTotalMb: null,
      storageAvailableMb: null,
      hardwareAcceleration: null,
      isLowMemoryDevice: false,
      recommendedHardwareTier: 'MID',
      maxContextTokens: 2048,
    };
  }

  /**
   * Validates whether a specific GGUF model can safely run within available RAM.
   */
  static canSafelyLoadModel(requiredRamMb: number): { canLoad: boolean; reason?: string } {
    const profile = this.getHardwareProfile();
    const safetyBufferMb = 500;
    if (profile.availableRamMb !== null && profile.availableRamMb - safetyBufferMb < requiredRamMb) {
      return {
        canLoad: false,
        reason: `Insufficient free RAM (${profile.availableRamMb} MB available, requires ${requiredRamMb} MB + ${safetyBufferMb} MB safety buffer).`,
      };
    }
    return { canLoad: true };
  }
}
