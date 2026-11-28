export type ThermalStatus =
  | 'UNKNOWN'
  | 'NORMAL'
  | 'LIGHT'
  | 'MODERATE'
  | 'SEVERE'
  | 'CRITICAL'
  | 'EMERGENCY'
  | 'SHUTDOWN';

export interface CpuCapabilities {
  supportedAbis: string[];
  coreCount: number | null;
  supportedFeatures: string[];
}

export interface GpuCapabilities {
  vendor: string;
  renderer: string;
  supportedApis: string[];
  supportedExtensions: string[];
}

export interface NpuCapabilities {
  vendor: string;
  availableProviders: string[];
  supported: boolean;
}

export interface MemoryCapabilities {
  totalMemoryBytes: number | null;
  availableMemoryBytes: number | null;
  lowMemoryDevice: boolean;
  thresholdBytes: number | null;
}

export interface ThermalCapabilities {
  status: ThermalStatus;
  supported: boolean;
}

export interface BatteryCapabilities {
  levelPercent: number | null;
  isCharging: boolean | null;
  isPowerSaveMode: boolean | null;
}

export interface NativeDeviceProfile {
  manufacturer: string;
  model: string;
  androidApi: number;
  cpu: CpuCapabilities;
  gpu: GpuCapabilities;
  npu: NpuCapabilities;
  memory: MemoryCapabilities;
  thermal: ThermalCapabilities;
  battery: BatteryCapabilities;
  profiledAtMs: number;
}

export interface NativeRuntimeConditions {
  thermal: ThermalCapabilities;
  battery: BatteryCapabilities;
  memory: MemoryCapabilities;
  sampledAtMs: number;
}
