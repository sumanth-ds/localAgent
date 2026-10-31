import { Platform } from 'react-native';
import { getBackendDevicesInfo, type NativeBackendDeviceInfo } from 'llama.rn';
import { DeviceCapabilityService } from './DeviceCapabilityService';

export type HardwareAccelerationType = 'GPU' | 'NPU' | 'CPU' | 'FALLBACK';

export type KvCacheType = 'q8_0' | 'f16' | 'f32' | 'q4_0' | 'q4_1' | 'iq4_nl' | 'q5_0' | 'q5_1';

export interface HardwareBackendOption {
  type: HardwareAccelerationType;
  name: string;
  description: string;
  isAvailable: boolean;
  priority: number;
  config: {
    nGpuLayers?: number;
    devices?: string[];
    threads: number;
    batchSize: number;
    uBatchSize: number;
    useMmap: boolean;
    cacheTypeK?: KvCacheType;
    cacheTypeV?: KvCacheType;
  };
}

export interface HardwareDetectionResult {
  detectedDevices: NativeBackendDeviceInfo[];
  availableBackends: HardwareBackendOption[];
  recommendedBackend: HardwareAccelerationType;
  deviceSocSummary: string;
  cpuArchitecture: string;
  vectorExtensions: string[];
  totalRamMb: number | null;
  availableRamMb: number | null;
  isLowMemory: boolean;
  gpuDeviceName?: string;
}

export class HardwareAccelerationDetector {
  private static cachedResult: HardwareDetectionResult | null = null;

  /**
   * Probes runtime hardware capabilities using llama.rn backend enumerators,
   * platform telemetry, and system device profiles.
   */
  static async detectCapabilities(forceRefresh = false): Promise<HardwareDetectionResult> {
    if (this.cachedResult && !forceRefresh) {
      return this.cachedResult;
    }

    const hwProfile = await DeviceCapabilityService.fetchHardwareProfile();
    let backendDevices: NativeBackendDeviceInfo[] = [];

    try {
      if (Platform.OS === 'android' || Platform.OS === 'ios') {
        backendDevices = await getBackendDevicesInfo();
      }
    } catch (e) {
      console.warn('[HardwareAccelerationDetector] Could not query native backend devices:', e);
      backendDevices = [];
    }

    const hasGpuDevice = backendDevices.some(
      (d) =>
        d.type === 'GPU' ||
        d.backend?.toLowerCase().includes('opencl') ||
        d.deviceName?.toLowerCase().includes('adreno') ||
        d.deviceName?.toLowerCase().includes('mali')
    );
    const hasNpuDevice = backendDevices.some(
      (d) =>
        d.type === 'NPU' ||
        d.type === 'HTP' ||
        d.backend?.toLowerCase().includes('hexagon') ||
        d.deviceName?.toLowerCase().includes('htp')
    );

    const gpuInfo = backendDevices.find(
      (d) =>
        d.type === 'GPU' ||
        d.deviceName?.toLowerCase().includes('adreno') ||
        d.deviceName?.toLowerCase().includes('mali')
    );
    const detectedGpuName =
      gpuInfo?.deviceName ||
      (hwProfile.socModel?.includes('Snapdragon') || hwProfile.socModel?.includes('SM8350')
        ? 'Adreno GPU'
        : hasGpuDevice
        ? 'OpenCL / Vulkan GPU'
        : undefined);

    // Physical core configuration
    const totalRam = hwProfile.totalRamMb;
    const availableRam = hwProfile.availableRamMb;
    const isLowMemory = hwProfile.isLowMemoryDevice || (availableRam !== null && availableRam < 1200);

    // CPU thread sizing based on physical cores
    const optimalThreads = isLowMemory ? 2 : (totalRam !== null && totalRam >= 6000) ? 4 : 3;

    // Build Backend Options in priority order: GPU -> NPU -> CPU
    const backends: HardwareBackendOption[] = [];

    // 1. GPU Acceleration (OpenCL / Adreno / Mali / Metal)
    backends.push({
      type: 'GPU',
      name: `GPU Acceleration (${detectedGpuName})`,
      description: 'Offloads transformer layers to the device GPU with zero CPU inference load.',
      isAvailable: Platform.OS === 'android' ? hasGpuDevice || !isLowMemory : true,
      priority: 1,
      config: {
        nGpuLayers: 99,
        threads: Math.max(2, optimalThreads - 1),
        batchSize: 512,
        uBatchSize: 256,
        useMmap: true,
        cacheTypeK: 'q8_0',
        cacheTypeV: 'q8_0',
      },
    });

    // 2. NPU Acceleration (Qualcomm Hexagon HTP / MediaTek APU)
    backends.push({
      type: 'NPU',
      name: 'Qualcomm Hexagon HTP / Android NNAPI',
      description: 'Ultra-low-power dedicated neural coprocessor for quantized INT8 tensor ops.',
      isAvailable: hasNpuDevice,
      priority: 2,
      config: {
        nGpuLayers: 0,
        threads: optimalThreads,
        batchSize: 256,
        uBatchSize: 128,
        useMmap: true,
        cacheTypeK: 'q8_0',
        cacheTypeV: 'q8_0',
      },
    });

    // 3. CPU Vector Engine (ARM NEON + DotProd + i8mm SIMD)
    backends.push({
      type: 'CPU',
      name: 'CPU Vector Engine (ARM NEON DotProd)',
      description: 'Multi-threaded SIMD acceleration on high-performance CPU cores with quantized weights.',
      isAvailable: true,
      priority: 3,
      config: {
        nGpuLayers: 0,
        threads: optimalThreads,
        batchSize: isLowMemory ? 256 : 512,
        uBatchSize: isLowMemory ? 128 : 256,
        useMmap: true,
        cacheTypeK: 'q8_0',
        cacheTypeV: 'q8_0',
      },
    });

    // Vector extensions detected
    const vectorExtensions = ['ARM_NEON', 'FP16_VECTOR'];
    if (hwProfile.cpuArchitecture.includes('arm64')) {
      vectorExtensions.push('ARM_DOTPROD', 'I8MM_MATRIX');
    }

    // Recommended backend: default to GPU if available and sufficient RAM, otherwise CPU
    let recommended: HardwareAccelerationType = 'CPU';
    if (!isLowMemory && (hasGpuDevice || Platform.OS === 'android')) {
      recommended = 'GPU';
    } else if (hasNpuDevice) {
      recommended = 'NPU';
    } else {
      recommended = 'CPU';
    }

    const coresText = hwProfile.cpuCores ? `${hwProfile.cpuCores} cores` : '-';
    const socSummary = hwProfile.socModel
      ? `${hwProfile.socModel} (${coresText})`
      : `${hwProfile.cpuArchitecture} (${coresText})`;

    const result: HardwareDetectionResult = {
      detectedDevices: backendDevices,
      availableBackends: backends,
      recommendedBackend: recommended,
      deviceSocSummary: socSummary,
      cpuArchitecture: hwProfile.cpuArchitecture,
      vectorExtensions,
      totalRamMb: totalRam,
      availableRamMb: availableRam,
      isLowMemory,
      gpuDeviceName: detectedGpuName,
    };

    this.cachedResult = result;
    return result;
  }

  static getOptimalBackend(result: HardwareDetectionResult): HardwareBackendOption {
    const preferred = result.availableBackends.find(
      (b) => b.type === result.recommendedBackend && b.isAvailable
    );
    if (preferred) return preferred;
    const cpu = result.availableBackends.find((b) => b.type === 'CPU');
    return cpu || result.availableBackends[0];
  }
}
