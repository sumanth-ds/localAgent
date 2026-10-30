export type MemoryCategory =
  | 'PROFILE'
  | 'PREFERENCE'
  | 'WORKFLOW'
  | 'PROJECT'
  | 'KNOWLEDGE'
  | 'INSTRUCTION'
  | 'CONTACT'
  | 'IMPORTANT_FACT';

export type MemoryScope = 'global' | 'project' | 'conversation';
export type MemorySource = 'explicit_user' | 'conversation_inference' | 'imported_data' | 'system_generated';
export type MemoryLifetime = 'permanent' | 'long_term' | 'temporary' | 'session_only';
export type MemoryKind = 'fact' | 'decision' | 'requirement' | 'constraint' | 'preference' | 'open_question' | 'action_item' | 'reference';

export interface MemoryRecord {
  id: string;
  factText: string;
  category: MemoryCategory;
  kind?: MemoryKind;
  scope: MemoryScope;
  projectId?: string;
  conversationId?: string;
  key?: string;
  confidence: number;
  importance: number;
  source: MemorySource;
  lifetime: MemoryLifetime;
  accessCount: number;
  createdAt: number;
  updatedAt: number;
  lastUsedAt?: number;
  expiresAt?: number;
  isActive: boolean;
  previousValue?: string;
}

export interface MemoryRetrievalDiagnostic {
  memoryId: string;
  scope: MemoryScope;
  source: MemorySource;
  confidence: number;
  importance: number;
  score: number;
  reason: string;
}

export interface ConversationContextMessage {
  sender: 'user' | 'assistant';
  text: string;
}
