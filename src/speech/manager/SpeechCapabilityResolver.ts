import type { UserSpeechPreferences } from '../contracts/SpeechConfig';
import type { SpeechEngineId } from '../contracts/SpeechResult';
import type { DeviceCapabilities } from '../device/DeviceCapabilityService';
import type { SpeechModelManifest } from '../models/SpeechModelCatalog';

/**
 * Filters and ranks available speech models for a given language, device, and
 * performance profile.
 *
 * Steps:
 * 1. Filter by language tag (case-insensitive, checks the `languages` array).
 * 2. Filter by `compatibility.minimumAndroidApi <= device.androidApiLevel`.
 * 3. Filter by ABI compatibility (intersection of `supportedAbis` and `device.supportedAbis`).
 * 4. Filter by `compatibility.minimumRamMb <= device.totalRamMb`.
 * 5. Sort by `profile`:
 *    - `'battery'`  → ascending by `sizeBytes` (smallest / fastest first).
 *    - `'quality'`  → descending by `sizeBytes` (largest / most accurate first).
 *    - `'balanced'` → middle element of the sorted-by-size list.
 *
 * @param models         The full model catalog.
 * @param device         Device hardware capabilities.
 * @param language       BCP-47 language tag to filter by.
 * @param profile        Performance profile determining sort order.
 * @returns              Sorted array of compatible models (may be empty).
 */
export function resolveSpeechModel(
  models: SpeechModelManifest[],
  device: DeviceCapabilities,
  language: string,
  profile: 'battery' | 'balanced' | 'quality'
): SpeechModelManifest[] {
  const langLower = language.toLowerCase();

  // 1. Filter by language
  let compatible = models.filter((m) =>
    m.languages.some((l) => l.toLowerCase() === langLower)
  );

  // 2. Filter by Android API level
  compatible = compatible.filter(
    (m) => m.compatibility.minimumAndroidApi <= device.androidApiLevel
  );

  // 3. Filter by ABI intersection
  compatible = compatible.filter((m) => {
    const modelAbis = new Set(m.compatibility.supportedAbis.map((a) => a.toLowerCase()));
    return device.supportedAbis.some((abi) => modelAbis.has(abi.toLowerCase()));
  });

  // 4. Filter by minimum RAM
  compatible = compatible.filter(
    (m) => m.compatibility.minimumRamMb <= device.totalRamMb
  );

  if (compatible.length === 0) return [];

  // Helper: total size in bytes across all files
  const totalSize = (m: SpeechModelManifest): number =>
    m.files.reduce((acc, f) => acc + f.sizeBytes, 0);

  // 5. Sort / select by profile
  const sorted = [...compatible].sort((a, b) => totalSize(a) - totalSize(b));

  if (profile === 'battery') return sorted;
  if (profile === 'quality') return sorted.reverse();

  // 'balanced' — return just the middle element (wrapped in an array for API consistency)
  const mid = Math.floor(sorted.length / 2);
  return [sorted[mid]];
}

/**
 * Resolves which speech engine to use based on user preferences, device
 * capabilities, and the set of installed Sherpa models.
 *
 * Logic:
 * - If `prefs.enginePreference` is not `'automatic'`, honour it directly.
 * - If `offlineOnly` is `true` and there are installed models for the
 *   requested language, prefer `'sherpa-onnx'`.
 * - Otherwise fall back to `'android'`.
 *
 * @param prefs           User speech preferences.
 * @param device          Device hardware capabilities (used for future extensions).
 * @param installedModels Models currently installed on-device.
 * @returns               The selected engine identifier.
 */
export function resolveEngine(
  prefs: UserSpeechPreferences,
  device: DeviceCapabilities,
  installedModels: SpeechModelManifest[]
): SpeechEngineId {
  if (prefs.enginePreference !== 'automatic') {
    return prefs.enginePreference as SpeechEngineId;
  }

  if (prefs.offlineOnly) {
    const langLower = prefs.language.toLowerCase();
    const hasInstalledModel = installedModels.some((m) =>
      m.languages.some((l) => l.toLowerCase() === langLower)
    );
    if (hasInstalledModel) return 'sherpa-onnx';
  }

  return 'android';
}
