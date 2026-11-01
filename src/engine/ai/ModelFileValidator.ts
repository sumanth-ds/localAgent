import CryptoJS from 'crypto-js';

export function hasValidGgufMagic(header: string): boolean {
  return header === 'GGUF';
}

export function createSha256Hasher() {
  return CryptoJS.algo.SHA256.create();
}

export function updateSha256FromBase64(
  hasher: ReturnType<typeof createSha256Hasher>,
  chunk: string
): number {
  const bytes = CryptoJS.enc.Base64.parse(chunk);
  hasher.update(bytes);
  return bytes.sigBytes;
}

export function finishSha256(hasher: ReturnType<typeof createSha256Hasher>): string {
  return hasher.finalize().toString(CryptoJS.enc.Hex);
}

export interface ModelChecksum {
  fileSizeBytes: number;
  /** File modification time (ms) captured when the digest was recorded. */
  modificationTime?: number;
  sha256: string;
}

export function matchesExpectedSha256(expected: string, actual: string): boolean {
  return /^[a-f\d]{64}$/i.test(expected) && expected.toLowerCase() === actual.toLowerCase();
}

export function parseModelChecksum(value: string): ModelChecksum | null {
  const trimmed = value.trim();

  // Current format: "<size>:<mtime>:<sha256>"
  const withModificationTime = trimmed.match(/^(\d+):(\d+(?:\.\d+)?):([a-f\d]{64})$/i);
  if (withModificationTime) {
    return {
      fileSizeBytes: Number(withModificationTime[1]),
      modificationTime: Number(withModificationTime[2]),
      sha256: withModificationTime[3].toLowerCase(),
    };
  }

  // Legacy format written by earlier app versions: "<size>:<sha256>"
  const legacy = trimmed.match(/^(\d+):([a-f\d]{64})$/i);
  if (!legacy) return null;
  return { fileSizeBytes: Number(legacy[1]), sha256: legacy[2].toLowerCase() };
}

export function formatModelChecksum(
  fileSizeBytes: number,
  sha256: string,
  modificationTime?: number
): string {
  const digest = sha256.toLowerCase();
  return modificationTime && modificationTime > 0
    ? `${fileSizeBytes}:${modificationTime}:${digest}`
    : `${fileSizeBytes}:${digest}`;
}
