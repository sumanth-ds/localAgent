# Conversation Data Model

**Document ID:** DOC-DATA-004  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Frontend & Data Architecture Team  
**Classification:** Data Modeling Specification  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Frontend Architecture Group | Chat session models, message turn schemas, tool payloads, and performance instrumentation. |

---

## 1. Chat Session & Message Schemas

```typescript
export interface ConversationSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  totalTurns: number;
  isArchived: boolean;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  createdAt: number;
  metadata?: {
    tokensConsumed?: number;
    latencyMs?: number;
    sttConfidence?: number;
    toolCallId?: string;
  };
}
```

## 2. On-Device Conversation Persistence

The app's conversation store persists conversation metadata and messages in the app-private files directory. Before writing, it encrypts the serialized snapshot with the Android Keystore-backed AES-256-GCM key. The active conversation ID is stored with the snapshot; transient streaming state is not persisted. A reader remains for the prior AES-256-CBC plus HMAC-SHA256 file format to allow migration.

Writes are debounced and serialized, and use a temporary file plus backup to reduce corruption risk. Startup hydration completes before the app's protected content is shown. Deleting all conversations removes the encrypted files and legacy conversation-only key; it does not delete the shared Android Keystore key used by other app security features. A failed read or write is surfaced in Chat rather than silently treated as a successful save.

This implementation now uses AES-256-GCM for conversation content, but does not yet use the SQLCipher database format described in the broader storage architecture documents. Android Keystore and local files require an installed native Android build for read/write operations.
