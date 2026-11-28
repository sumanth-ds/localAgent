import ExpoLocalAi from '../../../../modules/expo-local-ai/src';
import type {
  BatteryCapabilities,
  CpuCapabilities,
  GpuCapabilities,
  MemoryCapabilities,
  NativeDeviceProfile,
  NpuCapabilities,
  ThermalCapabilities,
} from '../../../../modules/expo-local-ai/src/ExpoLocalAi.types';

export type {
  BatteryCapabilities,
  CpuCapabilities,
  GpuCapabilities,
  MemoryCapabilities,
  NpuCapabilities,
  ThermalCapabilities,
};

export type DeviceProfile = NativeDeviceProfile;

export function createUnknownDeviceProfile(): DeviceProfile {
  return {
    manufacturer: 'unknown',
    model: 'unknown',
    androidApi: 0,
    cpu: {
      supportedAbis: [],
      coreCount: null,
      supportedFeatures: [],
    },
    gpu: {
      vendor: 'unknown',
      renderer: 'unknown',
      supportedApis: [],
      supportedExtensions: [],
    },
    npu: {
      vendor: 'unknown',
      availableProviders: [],
      supported: false,
    },
    memory: {
      totalMemoryBytes: null,
      availableMemoryBytes: null,
      lowMemoryDevice: false,
      thresholdBytes: null,
    },
    thermal: {
      status: 'UNKNOWN',
      supported: false,
    },
    battery: {
      levelPercent: null,
      isCharging: null,
      isPowerSaveMode: null,
    },
    profiledAtMs: Date.now(),
  };
}

export class DeviceProfilerService {
  private static cachedProfile: DeviceProfile | null = null;

  static async getProfile(forceRefresh = false): Promise<DeviceProfile> {
    if (!forceRefresh && this.cachedProfile) {
      return this.cachedProfile;
    }

    if (!ExpoLocalAi?.getDeviceProfileAsync) {
      const unknownProfile = createUnknownDeviceProfile();
      this.cachedProfile = unknownProfile;
      return unknownProfile;
    }

    try {
      const profile = await ExpoLocalAi.getDeviceProfileAsync(forceRefresh);
      this.cachedProfile = profile;
      return profile;
    } catch {
      const unknownProfile = createUnknownDeviceProfile();
      this.cachedProfile = unknownProfile;
      return unknownProfile;
    }
  }

  static clearCache(): void {
    this.cachedProfile = null;
  }
}
