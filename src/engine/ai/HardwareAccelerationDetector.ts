import { Platform } from 'react-native';
import { getBackendDevicesInfo, type NativeBackendDeviceInfo } from 'llama.rn';
import { DeviceCapabilityService } from './DeviceCapabilityService';
import { detectCpuVectorExtensions } from './CpuFeatureDetector';
import { BackendDownloadManager } from './BackendDownloadManager';
import { Logger } from '../diagnostics/Logger';

export type HardwareAccelerationType = 'GPU' | 'NPU' | 'CPU' | 'FALLBACK';

/**
 * Known GPU/NPU identifiers for fallback detection when getBackendDevicesInfo fails
 */
const KNOWN_GPU_PATTERNS = [
  'adreno', // Qualcomm Adreno GPU
  'mali', // ARM Mali GPU
  'powervr', // Imagination PowerVR GPU
  'intel uhd', // Intel integrated GPU
  'intel iris',
];

const _KNOWN_NPU_PATTERNS = [
  'hexagon', // Qualcomm Hexagon NPU
  'htp', // Qualcomm Hexagon Tensor Processor
  'npu', // Generic NPU
  'apu', // MediaTek APU
  'neural', // Apple Neural Engine (iOS)
  'a17', // Apple bionic neural
];

/**
 * Adreno 600 Series GPU OpenCL Guard (AUDIT-TECH-007 / AUDIT-AI-006):
 * Older Adreno 600-series OpenCL drivers (Snapdragon 855/865/888) have severe memory
 * segmentation bugs that crash native llama.cpp. Default to CPU vector engine instead.
 */
export function isAdreno600Gpu(gpuName: string | null | undefined): boolean {
  if (!gpuName) return false;
  return /adreno\s*(?:\(tm\)\s*)?6\d\d/i.test(gpuName);
}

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
  physicalGpuName?: string;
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

    const backendName = (device: NativeBackendDeviceInfo) =>
      `${device.backend} ${device.deviceName}`.toLowerCase();
    const isGpuDevice = (device: NativeBackendDeviceInfo) =>
      ['gpu', 'igpu'].includes(device.type.toLowerCase()) ||
      /opencl|vulkan|metal/.test(backendName(device));
    const isHexagonDevice = (device: NativeBackendDeviceInfo) =>
      /hexagon|\bhtp\d*\b/i.test(`${device.backend} ${device.deviceName}`);
    const gpuDevices = backendDevices.filter(isGpuDevice);
    const hexagonDevices = backendDevices.filter(isHexagonDevice);

    const hasPhysicalGpu = Boolean(
      hwProfile.physicalGpuName &&
      (KNOWN_GPU_PATTERNS.some((pattern) =>
        hwProfile.physicalGpuName?.toLowerCase().includes(pattern)
      ) ||
        hwProfile.physicalGpuName.trim().length > 0)
    );

    let hasGpuDevice = gpuDevices.length > 0 || hasPhysicalGpu;
    let hasNpuDevice = hexagonDevices.length > 0;
    let detectedGpuName = gpuDevices[0]?.deviceName;

    // Physical GPU and NPU hardware profiling
    if (hwProfile.physicalGpuName && !detectedGpuName) {
      detectedGpuName = hwProfile.physicalGpuName;
    } else if (!detectedGpuName && hasPhysicalGpu) {
      detectedGpuName = 'Adreno / Mali GPU';
    }

    // Check if GPU/NPU backend has been downloaded/installed into app storage
    try {
      const isGpuInstalled = await BackendDownloadManager.isBackendInstalled('GPU');
      if (isGpuInstalled) {
        hasGpuDevice = true;
        if (!detectedGpuName) {
          detectedGpuName = hwProfile.physicalGpuName || 'Adreno / Mali GPU';
        }
      }
      const isNpuInstalled = await BackendDownloadManager.isBackendInstalled('NPU');
      if (isNpuInstalled) {
        hasNpuDevice = true;
      }
    } catch (e) {
      Logger.debug('HardwareAccelerationDetector', 'Backend installed check failed', {
        error: e instanceof Error ? e.message : String(e),
      });
    }

    // Physical core configuration
    const totalRam = hwProfile.totalRamMb;
    const availableRam = hwProfile.availableRamMb;
    const isLowMemory =
      hwProfile.isLowMemoryDevice || (availableRam !== null && availableRam < 1200);

    // CPU thread sizing based on physical cores
    const memoryBasedThreads = isLowMemory ? 2 : totalRam !== null && totalRam >= 6000 ? 4 : 3;
    const optimalThreads = Math.max(
      1,
      Math.min(hwProfile.cpuCores ?? memoryBasedThreads, memoryBasedThreads)
    );

    // Build Backend Options in priority order: GPU -> NPU -> CPU
    const backends: HardwareBackendOption[] = [];

    // Adreno 600 Series GPU OpenCL Guard (AUDIT-TECH-007 / AUDIT-AI-006)
    // Older Adreno 600-series OpenCL drivers (Snapdragon 855/865/888) have severe memory
    // segmentation bugs that crash native llama.cpp. Default to CPU vector engine instead.
    const isAdreno600Series = isAdreno600Gpu(detectedGpuName);
    const isGpuAvailable = hasGpuDevice && !isAdreno600Series;

    // 1. GPU Acceleration (OpenCL / Adreno / Mali / Metal)
    backends.push({
      type: 'GPU',
      name: detectedGpuName ? `GPU Acceleration (${detectedGpuName})` : 'GPU Acceleration',
      description: isAdreno600Series
        ? 'Disabled for Adreno 600-series GPU to prevent driver crashes; CPU Vector Engine recommended.'
        : 'Offloads supported model layers to a detected GPU backend.',
      isAvailable: isGpuAvailable,
      priority: 1,
      config: {
        nGpuLayers: 99,
        threads: Math.max(2, optimalThreads - 1),
        batchSize: isLowMemory ? 256 : 512,
        uBatchSize: isLowMemory ? 128 : 256,
        useMmap: true,
        cacheTypeK: 'q8_0',
        cacheTypeV: 'q8_0',
      },
    });

    // 2. NPU Acceleration (Qualcomm Hexagon HTP / MediaTek APU)
    backends.push({
      type: 'NPU',
      name: 'Qualcomm Hexagon HTP',
      description: 'Experimental model-layer offload to a detected Hexagon HTP device.',
      isAvailable: hasNpuDevice,
      priority: 2,
      config: {
        nGpuLayers: 99,
        devices: hexagonDevices.map((device) => device.deviceName),
        threads: optimalThreads,
        batchSize: isLowMemory ? 128 : 256,
        uBatchSize: isLowMemory ? 64 : 128,
        useMmap: true,
        cacheTypeK: 'q8_0',
        cacheTypeV: 'q8_0',
      },
    });

    // 3. CPU Vector Engine (ARM NEON + DotProd + i8mm SIMD)
    backends.push({
      type: 'CPU',
      name: 'CPU Vector Engine (ARM NEON DotProd)',
      description:
        'Multi-threaded SIMD acceleration on high-performance CPU cores with quantized weights.',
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

    const vectorExtensions = detectCpuVectorExtensions(hwProfile.cpuFeatures);

    // Recommend only a backend that llama.cpp reported as available on this build.
    // Priority for lowest latency on mobile: NPU (fastest quantized) > GPU > CPU
    let recommended: HardwareAccelerationType = 'CPU';
    if (hasNpuDevice) {
      recommended = 'NPU';
    } else if (backends.find((backend) => backend.type === 'GPU')?.isAvailable) {
      recommended = 'GPU';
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
      physicalGpuName: hwProfile.physicalGpuName || undefined,
      gpuDeviceName: detectedGpuName,
    };

    console.log('[HardwareAccelerationDetector] Detection result:', {
      physicalGpuName: hwProfile.physicalGpuName,
      gpuDeviceName: detectedGpuName,
      hasGpuDevice,
      availableBackends: backends.map((b) => ({ type: b.type, isAvailable: b.isAvailable })),
      recommendedBackend: recommended,
    });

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
