import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import type { MemoryRecord } from '../../types/memory';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedVaultPayload,
} from './MemoryVaultCipher';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import { BiometricSecurityService } from '../security/BiometricSecurityService';
import { Logger } from '../diagnostics/Logger';
import { DatabaseClient } from '../storage/DatabaseClient';

const MEMORY_FILE = `${FileSystem.documentDirectory || ''}local-memory-v1.json`;
const BACKUP_FILE = `${MEMORY_FILE}.bak`;
const KEY_ID = 'local-memory-vault-key-v1';
let writeQueue = Promise.resolve();
let keyPromise: Promise<string> | null = null;

interface KeystoreEncryptedMemory {
  version: 2;
  algorithm: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
}

/** Local app-private persistence. No network APIs are used by this repository. */
export class LocalMemoryRepository {
  static async load(): Promise<{ records: MemoryRecord[]; enabled: boolean; error?: string }> {
    if (!FileSystem.documentDirectory)
      return {
        records: [],
        enabled: true,
        error: 'Secure local storage is unavailable on this device.',
      };
    if (useBiometricAuthStore.getState().isLocked) {
      return {
        records: [],
        enabled: true,
        error: 'App is locked with biometrics. Authenticate to access memory vault.',
      };
    }
    if (BiometricSecurityService.getInstance().isKeyInvalidated()) {
      return {
        records: [],
        enabled: true,
        error: 'Biometric enrollment changed on device; master key invalidated.',
      };
    }
    try {
      let info = await FileSystem.getInfoAsync(MEMORY_FILE);
      let sourceFile = MEMORY_FILE;
      if (!info.exists) {
        info = await FileSystem.getInfoAsync(BACKUP_FILE);
        sourceFile = BACKUP_FILE;
      }
      if (!info.exists) {
        try {
          const dbMemories = await DatabaseClient.getInstance().getAllMemories();
          if (dbMemories.length > 0) {
            return { records: dbMemories, enabled: true };
          }
        } catch {
          // No db fallback
        }
        return { records: [], enabled: true };
      }
      const encrypted = JSON.parse(await FileSystem.readAsStringAsync(sourceFile));
      let plaintext: string;
      if (
        encrypted &&
        typeof encrypted === 'object' &&
        encrypted.version === 2 &&
        encrypted.algorithm === 'AES-256-GCM' &&
        typeof encrypted.iv === 'string' &&
        typeof encrypted.ciphertext === 'string'
      ) {
        if (BiometricSecurityService.getInstance().isKeyInvalidated()) {
          throw new Error('Biometric enrollment changed on device; master key invalidated.');
        }
        const decrypted = BiometricSecurityService.getInstance().decryptData(
          encrypted.iv,
          encrypted.ciphertext
        );
        if (!decrypted.success || typeof decrypted.plaintext !== 'string') {
          throw new Error(
            decrypted.message ||
              'Memory vault authentication failed; encrypted records were left untouched.'
          );
        }
        plaintext = decrypted.plaintext;
      } else if (
        encrypted &&
        typeof encrypted === 'object' &&
        encrypted.version === 1 &&
        encrypted.iv &&
        encrypted.ciphertext &&
        encrypted.mac
      ) {
        const keyHex = await getKey(false);
        if (!keyHex)
          throw new Error(
            'The secure memory key is unavailable; encrypted records were left untouched.'
          );
        plaintext = decryptVaultPayload(encrypted as EncryptedVaultPayload, keyHex);
      } else {
        throw new Error('Memory vault format is invalid or unencrypted.');
      }
      const data = JSON.parse(plaintext);
      const rows = Array.isArray(data) ? data : data.records;
      if (sourceFile === BACKUP_FILE) {
        await FileSystem.moveAsync({ from: BACKUP_FILE, to: MEMORY_FILE });
      } else {
        await FileSystem.deleteAsync(BACKUP_FILE, { idempotent: true });
      }
      return {
        records: Array.isArray(rows)
          ? (rows.map(normalizeMemoryRecord).filter(Boolean) as MemoryRecord[])
          : [],
        enabled: data.memoryEnabled !== false,
      };
    } catch (error) {
      Logger.warn(
        'LocalMemoryRepository',
        'Could not unlock/read local memory vault; checking database fallback',
        {
          error: error instanceof Error ? error.message : String(error),
        }
      );
      try {
        const dbMemories = await DatabaseClient.getInstance().getAllMemories();
        if (dbMemories.length > 0) {
          return { records: dbMemories, enabled: true };
        }
      } catch {
        // Fallback failed
      }
      return {
        records: [],
        enabled: true,
        error:
          error instanceof Error ? error.message : 'Could not unlock the encrypted memory vault.',
      };
    }
  }

  static save(records: MemoryRecord[], memoryEnabled = true): Promise<void> {
    if (!FileSystem.documentDirectory)
      return Promise.reject(new Error('Secure local storage is unavailable on this device.'));
    if (useBiometricAuthStore.getState().isLocked) {
      return Promise.reject(new Error('Memory vault cannot be written while the app is locked.'));
    }
    if (BiometricSecurityService.getInstance().isKeyInvalidated()) {
      return Promise.reject(
        new Error('Biometric enrollment changed on device; master key invalidated.')
      );
    }
    const snapshot = JSON.stringify({ version: 1, memoryEnabled, records });
    writeQueue = writeQueue
      .catch((err) => {
        Logger.warn('LocalMemoryRepository', 'Previous memory write operation failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .then(async () => {
        if (useBiometricAuthStore.getState().isLocked) {
          throw new Error('Memory vault cannot be written while the app is locked.');
        }
        if (BiometricSecurityService.getInstance().isKeyInvalidated()) {
          throw new Error('Biometric enrollment changed on device; master key invalidated.');
        }
        const encrypted = BiometricSecurityService.getInstance().encryptData(snapshot);
        let serializedPayload: string;
        if (!encrypted.error && encrypted.iv && encrypted.ciphertext) {
          const payload: KeystoreEncryptedMemory = {
            version: 2,
            algorithm: 'AES-256-GCM',
            iv: encrypted.iv,
            ciphertext: encrypted.ciphertext,
          };
          serializedPayload = JSON.stringify(payload);
          try {
            await SecureStore.deleteItemAsync(KEY_ID);
          } catch {
            // Ignore
          }
        } else {
          const keyHex = await getKey(true);
          if (!keyHex) throw new Error('Could not access the secure memory key.');
          const ivBytes = await Crypto.getRandomBytesAsync(16);
          serializedPayload = JSON.stringify(encryptVaultPayload(snapshot, keyHex, ivBytes));
        }

        const temporaryFile = `${MEMORY_FILE}.tmp`;
        const backupFile = BACKUP_FILE;
        await FileSystem.writeAsStringAsync(temporaryFile, serializedPayload);
        const existing = await FileSystem.getInfoAsync(MEMORY_FILE);
        await FileSystem.deleteAsync(backupFile, { idempotent: true });
        if (existing.exists) await FileSystem.moveAsync({ from: MEMORY_FILE, to: backupFile });
        await FileSystem.moveAsync({ from: temporaryFile, to: MEMORY_FILE });
        await FileSystem.deleteAsync(backupFile, { idempotent: true });

        try {
          const db = DatabaseClient.getInstance();
          for (const record of records) {
            await db.saveMemory(record);
          }
        } catch (e) {
          Logger.warn('LocalMemoryRepository', 'Database relational sync warning', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      });
    return writeQueue;
  }

  static async clear(): Promise<void> {
    if (!FileSystem.documentDirectory)
      throw new Error('Secure local storage is unavailable on this device.');
    await writeQueue.catch((err) => {
      Logger.warn('LocalMemoryRepository', 'Previous queue operation failed before clear', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
    await SecureStore.deleteItemAsync(KEY_ID);
    keyPromise = null;
    await FileSystem.deleteAsync(MEMORY_FILE, { idempotent: true });
    await FileSystem.deleteAsync(BACKUP_FILE, { idempotent: true });
    await FileSystem.deleteAsync(`${MEMORY_FILE}.tmp`, { idempotent: true });

    try {
      const db = DatabaseClient.getInstance();
      const memories = await db.getAllMemories();
      for (const m of memories) {
        await db.deleteMemory(m.id);
      }
    } catch {
      // Ignore
    }
  }
}

async function getKey(create: boolean): Promise<string | null> {
  if (useBiometricAuthStore.getState().isLocked) return null;
  if (BiometricSecurityService.getInstance().isKeyInvalidated()) {
    throw new Error('Biometric enrollment changed on device; master key invalidated.');
  }
  if (!keyPromise) {
    keyPromise = (async () => {
      const current = await SecureStore.getItemAsync(KEY_ID);
      if (current) return current;
      if (!create) return '';
      const random = await Crypto.getRandomBytesAsync(64);
      const generated = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
      await SecureStore.setItemAsync(KEY_ID, generated, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      return generated;
    })();
  }
  try {
    const value = await keyPromise;
    return value || null;
  } finally {
    keyPromise = null;
  }
}

function normalizeMemoryRecord(value: unknown): MemoryRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.factText !== 'string') return null;
  const now = Date.now();
  const categories: Record<string, string> = {
    user_preference: 'PREFERENCE',
    personal_fact: 'IMPORTANT_FACT',
    contact_note: 'CONTACT',
    work_task: 'PROJECT',
    general_context: 'KNOWLEDGE',
  };
  const categoryStr = typeof record.category === 'string' ? record.category : '';
  const scopeStr = typeof record.scope === 'string' ? record.scope : 'global';
  return {
    ...record,
    id:
      typeof record.id === 'string'
        ? record.id
        : `mem-${now}-${Math.random().toString(36).slice(2, 7)}`,
    category: (categories[categoryStr] ||
      categoryStr ||
      'IMPORTANT_FACT') as MemoryRecord['category'],
    scope: (['global', 'project', 'conversation'].includes(scopeStr)
      ? scopeStr
      : 'global') as MemoryRecord['scope'],
    confidence:
      typeof record.confidence === 'number' && Number.isFinite(record.confidence)
        ? record.confidence
        : 0.95,
    importance:
      typeof record.importance === 'number' && Number.isFinite(record.importance)
        ? record.importance
        : 0.6,
    source: (typeof record.source === 'string'
      ? record.source
      : 'explicit_user') as MemoryRecord['source'],
    lifetime: (typeof record.lifetime === 'string'
      ? record.lifetime
      : 'long_term') as MemoryRecord['lifetime'],
    accessCount:
      typeof record.accessCount === 'number' && Number.isFinite(record.accessCount)
        ? record.accessCount
        : 0,
    createdAt:
      typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
        ? record.createdAt
        : now,
    updatedAt:
      typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : now,
    isActive: record.isActive !== false,
  } as MemoryRecord;
}
