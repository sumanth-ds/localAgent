/**
 * @file SpeechModelStorage.ts
 * @description Local filesystem management for speech models.
 * Provides root directory resolution, versioned path management,
 * and storage space queries.
 */

import * as FileSystem from 'expo-file-system/legacy';

const BASE_SPEECH_DIR = `${FileSystem.documentDirectory ?? ''}speech-models`;

/**
 * Returns the absolute path to the root storage directory for speech models.
 */
export function getModelsRootDir(): string {
  return BASE_SPEECH_DIR;
}

/**
 * Returns the directory path for a specific model version.
 * Example: `.../speech-models/sherpa-zipformer-en-20m-int8/1.0.0`
 */
export function getModelDir(modelId: string, version: string = '1.0.0'): string {
  return `${BASE_SPEECH_DIR}/${modelId}/${version}`;
}

/**
 * Returns the temporary working directory for in-progress downloads or staging.
 */
export function getTempDir(modelId: string): string {
  return `${BASE_SPEECH_DIR}/.tmp/${modelId}`;
}

/**
 * Ensures that the model directory exists, creating all intermediate folders.
 */
export async function ensureModelDir(modelId: string, version: string = '1.0.0'): Promise<string> {
  const dir = getModelDir(modelId, version);
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

/**
 * Ensures that the temporary staging directory exists.
 */
export async function ensureTempDir(modelId: string): Promise<string> {
  const dir = getTempDir(modelId);
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

/**
 * Queries the device for available free storage space in megabytes.
 */
export async function getAvailableStorageMb(): Promise<number> {
  try {
    const freeBytes = await FileSystem.getFreeDiskStorageAsync();
    return Math.floor(freeBytes / (1024 * 1024));
  } catch (err) {
    console.warn('[SpeechModelStorage] Could not query disk storage:', err);
    return 1024; // Sensible default fallback
  }
}

/**
 * Deletes a specific model directory and all its files.
 */
export async function deleteModelDir(modelId: string, version: string = '1.0.0'): Promise<void> {
  const dir = getModelDir(modelId, version);
  const info = await FileSystem.getInfoAsync(dir);
  if (info.exists) {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  }
}

/**
 * Cleans up temporary download artifacts for a given model.
 */
export async function cleanTempDir(modelId: string): Promise<void> {
  const dir = getTempDir(modelId);
  const info = await FileSystem.getInfoAsync(dir);
  if (info.exists) {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  }
}
