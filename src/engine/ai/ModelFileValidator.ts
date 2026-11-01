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
  sha256: string;
}

export function matchesExpectedSha256(expected: string, actual: string): boolean {
  return /^[a-f\d]{64}$/i.test(expected) && expected.toLowerCase() === actual.toLowerCase();
}

export function parseModelChecksum(value: string): ModelChecksum | null {
  const match = value.trim().match(/^(\d+):([a-f\d]{64})$/i);
  if (!match) return null;
  return { fileSizeBytes: Number(match[1]), sha256: match[2].toLowerCase() };
}

export function formatModelChecksum(fileSizeBytes: number, sha256: string): string {
  return `${fileSizeBytes}:${sha256.toLowerCase()}`;
}
