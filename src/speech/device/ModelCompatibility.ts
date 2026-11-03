/**
 * @file ModelCompatibility.ts
 * @description Model compatibility helpers and hardware validation filters.
 */

import type { SpeechModelManifest } from '../models/SpeechModelCatalog';
import type { DeviceCapabilities } from './DeviceCapabilityService';

export { resolveSpeechModel, resolveEngine } from '../manager/SpeechCapabilityResolver';

/**
 * Checks whether a single model manifest is strictly compatible with the given device capabilities.
 */
export function isModelCompatible(
  model: SpeechModelManifest,
  device: DeviceCapabilities
): { compatible: boolean; reason?: string } {
  if (model.compatibility.minimumAndroidApi > device.androidApiLevel) {
    return {
      compatible: false,
      reason: `Requires Android API ${model.compatibility.minimumAndroidApi}, device has ${device.androidApiLevel}`,
    };
  }

  const modelAbis = new Set(model.compatibility.supportedAbis.map((a) => a.toLowerCase()));
  const matchesAbi = device.supportedAbis.some((abi) => modelAbis.has(abi.toLowerCase()));
  if (!matchesAbi) {
    return {
      compatible: false,
      reason: `No matching CPU architecture. Model requires: ${model.compatibility.supportedAbis.join(', ')}`,
    };
  }

  if (model.compatibility.minimumRamMb > device.totalRamMb) {
    return {
      compatible: false,
      reason: `Requires at least ${model.compatibility.minimumRamMb}MB RAM, device has ${device.totalRamMb}MB`,
    };
  }

  return { compatible: true };
}
