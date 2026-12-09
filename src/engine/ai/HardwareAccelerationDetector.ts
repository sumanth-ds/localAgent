import { Platform } from 'react-native';
import { getBackendDevicesInfo, type NativeBackendDeviceInfo } from './LlamaTypes';
import { DeviceCapabilityService } from './DeviceCapabilityService';
import { detectCpuVectorExtensions } from './CpuFeatureDetector';
import { BackendDownloadManager } from './BackendDownloadManager';
import { Logger } from '../diagnostics/Logger';

export type HardwareAccelerationType = 'GPU' | 'NPU' | 'CPU' | 'FALLBACK';

/**
 * Capability hierarchy separating physical GPU presence from verified llama.rn compute readiness.
 */
export type GpuCapabilityState =
  | 'NONE'
  | 'PHYSICAL_GPU_DETECTED'
  | 'COMPUTE_BACKEND_FOUND'
  | 'BACKEND_INITIALIZED'
  | 'MODEL_OFFLOAD_SUPPORTED'
  | 'GPU_INFERENCE_VERIFIED'
  | 'GPU_RUNTIME_FAILED';

export interface BackendRuntimeStatus {
  requestedBackend: HardwareAccelerationType;
  selectedDeviceName?: string;
  selectedBackend?: string;
  requestedGpuLayers: number;
  actualGpuLayers: number | null;
  initializationSucceeded: boolean;
  inferenceVerified: boolean;
}

/**
 * Verified against llama.rn 0.13.0-rc.8: n_gpu_layers = 99 offloads all model layers
 * (for models with <= 99 layers) onto the selected GPU backend.
 */
export const GPU_OFFLOAD_ALL = 99;

export interface GpuCompatibilityRule {
  id: string;
  version: string;
  reason: string;
  matches: (gpuName: string | null | undefined, backendName: string | null | undefined) => boolean;
}

/**
 * Adreno 600 Series GPU OpenCL Guard (AUDIT-TECH-007 / AUDIT-AI-006):
 * Older Adreno 600-series OpenCL drivers (Snapdragon 855/865/888) have severe memory
 * segmentation bugs that crash native llama.cpp. Default to CPU vector engine instead.
 */
export function isAdreno600Gpu(gpuName: string | null | undefined): boolean {
  if (!gpuName) return false;
  return /adreno\s*(?:\(tm\)\s*)?6\d\d/i.test(gpuName);
}

export const GPU_COMPATIBILITY_DENYLIST: readonly GpuCompatibilityRule[] = [
  {
    id: 'adreno-600-opencl',
    version: '1.0.0',
    reason: 'Adreno 600-series OpenCL drivers have memory segmentation bugs in llama.cpp.',
    matches: (gpuName, backendName) => {
      const backend = (backendName || '').toLowerCase();
      return (backend === '' || backend.includes('opencl')) && isAdreno600Gpu(gpuName);
    },
  },
];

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
  gpuCapabilityState: GpuCapabilityState;
  deviceSocSummary: string;
  cpuArchitecture: string;
  vectorExtensions: string[];
  totalRamMb: number | null;
  availableRamMb: number | null;
  isLowMemory: boolean;
  physicalGpuName?: string;
  gpuDeviceName?: string;
  gpuBackendName?: string;
  gpuMaxMemoryBytes?: number;
}

export interface EvaluatedGpuCapability {
  capabilityState: GpuCapabilityState;
  isGpuAvailable: boolean;
  eligibleDevices: NativeBackendDeviceInfo[];
  selectedDevice: NativeBackendDeviceInfo | null;
  blockedReason: string | null;
}

export function isLlamaGpuDevice(device: NativeBackendDeviceInfo): boolean {
  const type = (device.type || '').toLowerCase();
  const backendAndName = `${device.backend || ''} ${device.deviceName || ''}`.toLowerCase();
  return ['gpu', 'igpu'].includes(type) || /opencl|vulkan|metal/.test(backendAndName);
}

export function evaluateGpuCapability(
  backendDevices: NativeBackendDeviceInfo[],
  physicalGpuName?: string | null
): EvaluatedGpuCapability {
  const gpuDevices = backendDevices.filter(isLlamaGpuDevice);
  const eligibleDevices: NativeBackendDeviceInfo[] = [];
  let blockedReason: string | null = null;

  for (const device of gpuDevices) {
    const matchedRule = GPU_COMPATIBILITY_DENYLIST.find(
      (rule) =>
        rule.matches(device.deviceName, device.backend) ||
        rule.matches(physicalGpuName, device.backend)
    );
    if (matchedRule) {
      blockedReason = matchedRule.reason;
      continue;
    }
    eligibleDevices.push(device);
  }

  if (eligibleDevices.length > 0) {
    return {
      capabilityState: 'COMPUTE_BACKEND_FOUND',
      isGpuAvailable: true,
      eligibleDevices,
      selectedDevice: eligibleDevices[0],
      blockedReason: null,
    };
  }

  const hasPhysicalGpu = Boolean(physicalGpuName && physicalGpuName.trim().length > 0);
  if (!blockedReason && hasPhysicalGpu && isAdreno600Gpu(physicalGpuName)) {
    blockedReason =
      'Disabled for Adreno 600-series GPU to prevent OpenCL driver crashes; CPU Vector Engine recommended.';
  }

  return {
    capabilityState: hasPhysicalGpu ? 'PHYSICAL_GPU_DETECTED' : 'NONE',
    isGpuAvailable: false,
    eligibleDevices: [],
    selectedDevice: null,
    blockedReason,
  };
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

    const isHexagonDevice = (device: NativeBackendDeviceInfo) =>
      /hexagon|\bhtp\d*\b/i.test(`${device.backend} ${device.deviceName}`);
    const hexagonDevices = backendDevices.filter(isHexagonDevice);
    const gpuEval = evaluateGpuCapability(backendDevices, hwProfile.physicalGpuName);

    let hasNpuDevice = hexagonDevices.length > 0;
    // Only report a verified llama.rn GPU device as gpuDeviceName; physicalGpuName remains advisory.
    const detectedGpuName = gpuEval.selectedDevice?.deviceName;

    // Check if NPU backend has been downloaded/installed into app storage
    try {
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
    const isGpuAvailable = gpuEval.isGpuAvailable;
    const displayGpuName = detectedGpuName || hwProfile.physicalGpuName || undefined;

    // 1. GPU Acceleration (OpenCL / Vulkan / Metal via llama.rn)
    backends.push({
      type: 'GPU',
      name: displayGpuName ? `GPU Acceleration (${displayGpuName})` : 'GPU Acceleration',
      description:
        gpuEval.blockedReason ||
        (isGpuAvailable
          ? `Offloads supported model layers to ${gpuEval.selectedDevice?.backend || 'GPU'} (${detectedGpuName}).`
          : 'No compatible llama.rn GPU compute backend was detected on this build.'),
      isAvailable: isGpuAvailable,
      priority: 1,
      config: {
        nGpuLayers: isGpuAvailable ? GPU_OFFLOAD_ALL : 0,
        devices: gpuEval.eligibleDevices.map((device) => device.deviceName),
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
        nGpuLayers: GPU_OFFLOAD_ALL,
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
    } else if (isGpuAvailable) {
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
      gpuCapabilityState: gpuEval.capabilityState,
      deviceSocSummary: socSummary,
      cpuArchitecture: hwProfile.cpuArchitecture,
      vectorExtensions,
      totalRamMb: totalRam,
      availableRamMb: availableRam,
      isLowMemory,
      physicalGpuName: hwProfile.physicalGpuName || undefined,
      gpuDeviceName: detectedGpuName,
      gpuBackendName: gpuEval.selectedDevice?.backend,
      gpuMaxMemoryBytes: gpuEval.selectedDevice?.maxMemorySize,
    };

    console.log('[HardwareAccelerationDetector] Detection result:', {
      physicalGpuName: hwProfile.physicalGpuName,
      gpuDeviceName: detectedGpuName,
      gpuCapabilityState: gpuEval.capabilityState,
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
