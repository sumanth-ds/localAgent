import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import type { Conversation } from '../../types/conversation';
import { decryptVaultPayload, encryptVaultPayload, type EncryptedVaultPayload } from '../memory/MemoryVaultCipher';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import { BiometricSecurityService } from '../security/BiometricSecurityService';
import { Logger } from '../diagnostics/Logger';
import { DatabaseClient } from './DatabaseClient';

const CONVERSATION_FILE = `${FileSystem.documentDirectory || ''}local-conversations-v1.json`;
const BACKUP_FILE = `${CONVERSATION_FILE}.bak`;
const LEGACY_KEY_ID = 'local-conversation-vault-key-v1';
let writeQueue: Promise<void> = Promise.resolve();

export interface ConversationSnapshot {
  conversations: Conversation[];
  activeConversationId: string | null;
}

interface KeystoreEncryptedConversation {
  version: 2;
  algorithm: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
}

/** Encrypts conversation history with the Android Keystore-backed AES-GCM key. */
export class LocalConversationRepository {
  static async load(): Promise<{ snapshot: ConversationSnapshot | null; error?: string }> {
    if (!FileSystem.documentDirectory) {
      return { snapshot: null, error: 'Secure local conversation storage is unavailable on this device.' };
    }
    if (useBiometricAuthStore.getState().isLocked) {
      return { snapshot: null, error: 'App is locked with biometrics. Authenticate to access conversation history.' };
    }

    try {
      let info = await FileSystem.getInfoAsync(CONVERSATION_FILE);
      let sourceFile = CONVERSATION_FILE;
      if (!info.exists) {
        info = await FileSystem.getInfoAsync(BACKUP_FILE);
        sourceFile = BACKUP_FILE;
      }
      if (!info.exists) {
        const recovered = await recoverFromDatabase();
        if (recovered && recovered.conversations.length > 0) {
          return { snapshot: recovered };
        }
        return { snapshot: null };
      }

      const payload = JSON.parse(await FileSystem.readAsStringAsync(sourceFile)) as
        KeystoreEncryptedConversation | EncryptedVaultPayload;
      let plaintext: string;
      if ('algorithm' in payload && payload.version === 2 && payload.algorithm === 'AES-256-GCM') {
        const decrypted = BiometricSecurityService.getInstance().decryptData(payload.iv, payload.ciphertext);
        if (!decrypted.success || typeof decrypted.plaintext !== 'string') {
          throw new Error(decrypted.message || 'Conversation authentication failed; history was left untouched.');
        }
        plaintext = decrypted.plaintext;
      } else if (payload.version === 1 && 'mac' in payload && payload.iv && payload.ciphertext && payload.mac) {
        const legacyKey = await SecureStore.getItemAsync(LEGACY_KEY_ID);
        if (!legacyKey) throw new Error('The legacy conversation key is unavailable; encrypted history was left untouched.');
        plaintext = decryptVaultPayload(payload, legacyKey);
      } else {
        throw new Error('Conversation vault format is invalid or unencrypted.');
      }

      const data = JSON.parse(plaintext) as Partial<ConversationSnapshot>;
      if (!Array.isArray(data.conversations)) throw new Error('Conversation vault data is invalid.');
      const conversations = data.conversations.filter(isConversation);
      const activeConversationId = typeof data.activeConversationId === 'string' &&
        conversations.some((conversation) => conversation.id === data.activeConversationId)
        ? data.activeConversationId
        : conversations[0]?.id ?? null;

      if (sourceFile === BACKUP_FILE) {
        await FileSystem.moveAsync({ from: BACKUP_FILE, to: CONVERSATION_FILE });
      } else {
        await FileSystem.deleteAsync(BACKUP_FILE, { idempotent: true });
      }
      return { snapshot: { conversations, activeConversationId } };
    } catch (error) {
      Logger.warn('LocalConversationRepository', 'Could not unlock/read encrypted history; attempting database fallback', {
        error: error instanceof Error ? error.message : String(error),
      });
      try {
        const recovered = await recoverFromDatabase();
        if (recovered && recovered.conversations.length > 0) {
          return { snapshot: recovered };
        }
      } catch (recErr) {
        Logger.warn('LocalConversationRepository', 'Database fallback recovery failed', {
          error: recErr instanceof Error ? recErr.message : String(recErr),
        });
      }
      return {
        snapshot: null,
        error: error instanceof Error ? error.message : 'Could not unlock encrypted conversation history.',
      };
    }
  }

  static save(snapshot: ConversationSnapshot): Promise<void> {
    if (!FileSystem.documentDirectory) {
      return Promise.reject(new Error('Secure local conversation storage is unavailable on this device.'));
    }
    if (useBiometricAuthStore.getState().isLocked) {
      return Promise.reject(new Error('Conversation history cannot be written while the app is locked.'));
    }
    const serialized = JSON.stringify({
      conversations: snapshot.conversations.map((conversation) => ({
        ...conversation,
        messages: conversation.messages.map(({ isStreaming: _streaming, ...message }) => message),
      })),
      activeConversationId: snapshot.activeConversationId,
    });

    writeQueue = writeQueue
      .catch((err) => {
        Logger.warn('LocalConversationRepository', 'Previous conversation write failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .then(async () => {
      if (useBiometricAuthStore.getState().isLocked) {
        throw new Error('Conversation history cannot be written while the app is locked.');
      }
      const encrypted = BiometricSecurityService.getInstance().encryptData(serialized);
      if (encrypted.error || !encrypted.iv || !encrypted.ciphertext) {
        throw new Error(encrypted.message || 'Could not encrypt conversation history with Android Keystore.');
      }
      const payload: KeystoreEncryptedConversation = {
        version: 2,
        algorithm: 'AES-256-GCM',
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
      };
      const temporaryFile = `${CONVERSATION_FILE}.tmp`;
      await FileSystem.writeAsStringAsync(temporaryFile, JSON.stringify(payload));
      const existing = await FileSystem.getInfoAsync(CONVERSATION_FILE);
      await FileSystem.deleteAsync(BACKUP_FILE, { idempotent: true });
      if (existing.exists) await FileSystem.moveAsync({ from: CONVERSATION_FILE, to: BACKUP_FILE });
      await FileSystem.moveAsync({ from: temporaryFile, to: CONVERSATION_FILE });
      await FileSystem.deleteAsync(BACKUP_FILE, { idempotent: true });
      await SecureStore.deleteItemAsync(LEGACY_KEY_ID);

      try {
        const db = DatabaseClient.getInstance();
        const txId = db.beginTransaction();
        try {
          for (const conv of snapshot.conversations) {
            await db.recordSession(conv.id);
            for (const msg of conv.messages) {
              await db.recordMessage(msg.id, conv.id, msg.sender, msg.text);
            }
          }
          await db.commitTransaction(txId);
        } catch (innerErr) {
          await db.rollbackTransaction(txId);
          throw innerErr;
        }
      } catch (e) {
        Logger.warn('LocalConversationRepository', 'Database relational sync warning', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    });
    return writeQueue;
  }

  static clear(): Promise<void> {
    if (!FileSystem.documentDirectory) {
      return Promise.reject(new Error('Secure local conversation storage is unavailable on this device.'));
    }
    writeQueue = writeQueue
      .catch((err) => {
        Logger.warn('LocalConversationRepository', 'Previous queue operation failed before clear', {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .then(async () => {
      await FileSystem.deleteAsync(CONVERSATION_FILE, { idempotent: true });
      await FileSystem.deleteAsync(BACKUP_FILE, { idempotent: true });
      await FileSystem.deleteAsync(`${CONVERSATION_FILE}.tmp`, { idempotent: true });
      await FileSystem.deleteAsync(`${FileSystem.documentDirectory}chat-attachments/`, { idempotent: true });
      await SecureStore.deleteItemAsync(LEGACY_KEY_ID);
      await DatabaseClient.getInstance().wipeAllData();
    });
    return writeQueue;
  }
}

async function recoverFromDatabase(): Promise<ConversationSnapshot | null> {
  try {
    const db = DatabaseClient.getInstance();
    await db.initializeDatabase();
    const sessions = await db.getAllSessions();
    if (!sessions || sessions.length === 0) return null;
    const conversations: Conversation[] = [];
    for (const session of sessions) {
      const dbMessages = await db.getMessagesForSession(session.sessionId);
      const messages = dbMessages.map((m) => ({
        id: m.messageId,
        sender: (m.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        text: m.content,
        timestamp: new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }));
      conversations.push({
        id: session.sessionId,
        title: session.sessionId === 'conv_default' ? 'New Conversation' : 'Recovered Conversation',
        lastMessageSnippet: messages[messages.length - 1]?.text?.slice(0, 50) || 'Recovered session',
        updatedAt: session.createdAt,
        messages,
      });
    }
    return {
      conversations,
      activeConversationId: conversations[0]?.id ?? null,
    };
  } catch {
    return null;
  }
}


function isConversation(value: unknown): value is Conversation {
  if (!value || typeof value !== 'object') return false;
  const conversation = value as Partial<Conversation>;
  return typeof conversation.id === 'string' &&
    typeof conversation.title === 'string' &&
    typeof conversation.lastMessageSnippet === 'string' &&
    typeof conversation.updatedAt === 'number' &&
    Array.isArray(conversation.messages);
}
