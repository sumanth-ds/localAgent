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
