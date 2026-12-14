import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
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
  iv: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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
    throw new Error('Secure random byte generator is unavailable.');
  }
}

async function deriveAesGcmKey(secretInput: string, saltHex: string) {
  if (typeof globalThis.crypto?.subtle?.importKey !== 'function') {
    throw new Error('WebCrypto SubtleCrypto is required for encrypted vault backups.');
  }
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretInput),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex) as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createEncryptedVaultBackup(
  passphrase: string,
  bundle: Omit<VaultBackupBundle, 'version' | 'exportedAt'>
): Promise<EncryptedVaultFile> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }

  const saltBytes = await getSecureRandomBytes(16);
  const ivBytes = await getSecureRandomBytes(12);
  const saltHex = bytesToHex(saltBytes);
  const aesKey = await deriveAesGcmKey(passphrase, saltHex);

  const plaintext = JSON.stringify({
    version: 1,
    exportedAt: Date.now(),
    memories: bundle.memories,
    routines: bundle.routines,
  } satisfies VaultBackupBundle);

  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes as unknown as BufferSource },
    aesKey,
    new TextEncoder().encode(plaintext)
  );

  return {
    format: 'kyvanta-vault-v1',
    salt: saltHex,
    iv: bytesToBase64(ivBytes),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

export async function restoreEncryptedVaultBackup(
  vaultFile: EncryptedVaultFile,
  passphrase: string
): Promise<VaultBackupBundle> {
  if (vaultFile.format !== 'kyvanta-vault-v1') {
    throw new Error('Unsupported backup file format.');
  }
  const aesKey = await deriveAesGcmKey(passphrase, vaultFile.salt);
  const ivBytes = base64ToBytes(vaultFile.iv);
  const cipherBytes = base64ToBytes(vaultFile.ciphertext);

  const decryptedBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes as unknown as BufferSource },
    aesKey,
    cipherBytes as unknown as BufferSource
  );

  const plaintext = new TextDecoder().decode(decryptedBuf);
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
