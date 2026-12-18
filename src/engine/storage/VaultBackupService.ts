import CryptoJS from 'crypto-js';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import {
  encryptVaultPayload,
  decryptVaultPayload,
  type EncryptedVaultPayload,
} from '../memory/MemoryVaultCipher';
import type { MemoryRecord } from '../../types/memory';
import type { VoiceRoutine } from '../../state/useRoutinesStore';

export interface VaultBackupBundle {
  version: 1;
  exportedAt: number;
  memories: MemoryRecord[];
  routines: VoiceRoutine[];
}

export interface EncryptedVaultFile {
  format: 'kyvanta-vault-v1';
  salt: string;
  payload: EncryptedVaultPayload;
}

function deriveKeyHex(passphrase: string, saltHex: string): string {
  // 512-bit derived key (64 hex chars AES-256 + 64 hex chars HMAC-SHA256)
  return CryptoJS.PBKDF2(passphrase, CryptoJS.enc.Hex.parse(saltHex), {
    keySize: 512 / 32,
    iterations: 10000,
    hasher: CryptoJS.algo.SHA256,
  }).toString(CryptoJS.enc.Hex);
}

async function getSecureRandomBytes(length: number): Promise<Uint8Array> {
  try {
    return await Crypto.getRandomBytesAsync(length);
  } catch {
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const buf = new Uint8Array(length);
      globalThis.crypto.getRandomValues(buf);
      return buf;
    }
    const wordArray = CryptoJS.lib.WordArray.random(length);
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) {
      bytes[i] = (wordArray.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
    }
    return bytes;
  }
}

export async function createEncryptedVaultBackup(
  passphrase: string,
  bundle: Omit<VaultBackupBundle, 'version' | 'exportedAt'>
): Promise<EncryptedVaultFile> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }

  const saltBytes = await getSecureRandomBytes(16);
  const ivBytes = await getSecureRandomBytes(16);
  const saltHex = Array.from(saltBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const keyHex = deriveKeyHex(passphrase, saltHex);

  const plaintext = JSON.stringify({
    version: 1,
    exportedAt: Date.now(),
    memories: bundle.memories,
    routines: bundle.routines,
  } satisfies VaultBackupBundle);

  const payload = encryptVaultPayload(plaintext, keyHex, ivBytes);
  return {
    format: 'kyvanta-vault-v1',
    salt: saltHex,
    payload,
  };
}

export function restoreEncryptedVaultBackup(
  vaultFile: EncryptedVaultFile,
  passphrase: string
): VaultBackupBundle {
  if (vaultFile.format !== 'kyvanta-vault-v1') {
    throw new Error('Unsupported backup file format.');
  }
  const keyHex = deriveKeyHex(passphrase, vaultFile.salt);
  const plaintext = decryptVaultPayload(vaultFile.payload, keyHex);
  const parsed = JSON.parse(plaintext) as VaultBackupBundle;
  if (parsed.version !== 1 || !Array.isArray(parsed.memories)) {
    throw new Error('Corrupted vault backup contents.');
  }
  return parsed;
}

export async function writeVaultBackupToDocuments(
  passphrase: string,
  bundle: Omit<VaultBackupBundle, 'version' | 'exportedAt'>
): Promise<string> {
  const docDir = FileSystem.documentDirectory;
  if (!docDir) {
    throw new Error('Document storage is unavailable.');
  }
  const encrypted = await createEncryptedVaultBackup(passphrase, bundle);
  const filePath = `${docDir}kyvanta-vault-backup-${Date.now()}.kyvanta`;
  await FileSystem.writeAsStringAsync(filePath, JSON.stringify(encrypted));
  return filePath;
}
