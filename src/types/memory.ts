export type MemoryCategory =
  | 'user_preference'
  | 'personal_fact'
  | 'contact_note'
  | 'work_task'
  | 'general_context';

export interface MemoryRecord {
  id: string;
  factText: string;
  category: MemoryCategory;
  confidence: number;
  accessCount: number;
  createdAt: number;
  updatedAt: number;
}
