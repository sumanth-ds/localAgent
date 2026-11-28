import { requireNativeModule, EventEmitter } from 'expo-modules-core';
import type { ExpoVoiceServiceModuleContract, VulkanComputeContextInfo } from './ExpoVoiceService.types';

export * from './ExpoVoiceService.types';

let NativeModule: ExpoVoiceServiceModuleContract | null = null;
let eventEmitter: any = null;

try {
  NativeModule = requireNativeModule<ExpoVoiceServiceModuleContract>('ExpoVoiceService');
  eventEmitter = (NativeModule as any)?.addListener ? NativeModule : new EventEmitter(NativeModule as any);
} catch (e) {
  NativeModule = null;
  eventEmitter = null;
}

/**
 * Hashes a file with the native SHA-256 implementation.
 *
 * Returns `null` when the native module is unavailable (Expo Go, iOS, web) so
 * callers can fall back to the JavaScript implementation.
 */
export async function hashFileSha256(path: string): Promise<string | null> {
  if (!NativeModule?.hashFileSha256) return null;
  return NativeModule.hashFileSha256(path);
}

/**
 * Initializes and validates the Android Vulkan Compute context.
 */
export async function initVulkanComputeContext(): Promise<VulkanComputeContextInfo | null> {
  if (!NativeModule?.initVulkanComputeContext) return null;
  return NativeModule.initVulkanComputeContext();
}

export async function setMicSoundPolicy(suppressStart: boolean, suppressStop: boolean): Promise<boolean> {
  if (!NativeModule?.setMicSoundPolicy) return false;
  return NativeModule.setMicSoundPolicy(suppressStart, suppressStop);
}

export async function startPcmCapture(listeningSessionId?: string): Promise<boolean> {
  if (!NativeModule?.startPcmCapture) return false;
  return NativeModule.startPcmCapture(listeningSessionId);
}

export async function stopPcmCapture(): Promise<string> {
  if (!NativeModule?.stopPcmCapture) return 'LIFECYCLE_TERMINATED';
  return NativeModule.stopPcmCapture();
}

export { eventEmitter };
export default NativeModule;
