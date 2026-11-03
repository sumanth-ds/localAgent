import { hashFileSha256 } from '../../../modules/expo-voice-service/src';

/**
 * Verifies the SHA-256 checksum of a single file using the native
 * `hashFileSha256` implementation from `ExpoVoiceService`.
 *
 * Graceful fallback: when the native module is unavailable (e.g. Expo Go,
 * iOS, or web) the function returns `true` and emits a development warning so
 * that the rest of the install pipeline is not blocked.
 *
 * @param filePath       Absolute path to the file on-device.
 * @param expectedSha256 Expected lowercase hex-encoded SHA-256 digest.
 * @returns              `true` if the digest matches, `false` otherwise.
 */
export async function verifyFile(
  filePath: string,
  expectedSha256: string
): Promise<boolean> {
  // Skip verification when no expected checksum is provided
  if (!expectedSha256) return true;

  try {
    const actual = await hashFileSha256(filePath);

    if (actual === null) {
      // Native module unavailable — warn in dev, allow through in production
      if (__DEV__) {
        console.warn(
          '[SpeechModelVerifier] hashFileSha256 is not available on this platform. ' +
            'Skipping integrity check for: ' +
            filePath
        );
      }
      return true;
    }

    return actual.toLowerCase() === expectedSha256.toLowerCase();
  } catch (err) {
    console.warn('[SpeechModelVerifier] verifyFile error:', err);
    // Fail-closed on unexpected errors
    return false;
  }
}

/**
 * Verifies the SHA-256 checksums of every file in a model directory.
 *
 * @param modelDir Directory containing the model files.
 * @param files    Array of `{ name, sha256 }` descriptors from the manifest.
 * @returns        `true` only if every file passes its checksum, `false` if
 *                 any file fails or is inaccessible.
 */
export async function verifyModel(
  modelDir: string,
  files: { name: string; sha256: string }[]
): Promise<boolean> {
  for (const file of files) {
    const filePath = `${modelDir}/${file.name}`;
    const ok = await verifyFile(filePath, file.sha256);
    if (!ok) {
      console.warn(
        `[SpeechModelVerifier] Checksum mismatch for "${file.name}" in "${modelDir}".`
      );
      return false;
    }
  }
  return true;
}
