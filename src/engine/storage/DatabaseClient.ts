import type { MemoryRecord } from '../../types/memory';
import type { ToolInvocationRecord } from '../../types/tools';

/** Legacy placeholder retained for existing imports. Memory records are persisted by LocalMemoryRepository. */
export class DatabaseClient {
  private static instance: DatabaseClient | null = null;
  private isInitialized = false;

  static getInstance(): DatabaseClient {
    if (!this.instance) {
      this.instance = new DatabaseClient();
    }
    return this.instance;
  }

  async initializeDatabase(): Promise<boolean> {
    this.isInitialized = true;
    return true;
  }

  async saveMemory(record: MemoryRecord): Promise<void> {
    if (!this.isInitialized) await this.initializeDatabase();
    // Use LocalMemoryRepository for encrypted memory persistence.
  }

  async logToolExecution(record: ToolInvocationRecord): Promise<void> {
    if (!this.isInitialized) await this.initializeDatabase();
    // Persists to local tool_invocations table
  }

  async wipeAllData(): Promise<void> {
    this.isInitialized = false;
  }
}
