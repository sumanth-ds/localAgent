import type { AgentTask, TaskStatus } from '../contracts/AgentTask';

/**
 * In-memory registry of active and recent tasks.
 * Never logs or persists raw message bodies or email contents in diagnostics.
 */
export class ExecutionRegistry {
  private static instance: ExecutionRegistry | null = null;
  private tasks = new Map<string, AgentTask>();

  static getInstance(): ExecutionRegistry {
    if (!this.instance) {
      this.instance = new ExecutionRegistry();
    }
    return this.instance;
  }

  save(task: AgentTask): void {
    this.tasks.set(task.taskId, {
      ...task,
      updatedAt: Date.now(),
    });
  }

  get(taskId: string): AgentTask | undefined {
    return this.tasks.get(taskId);
  }

  updateStatus(taskId: string, status: TaskStatus, summary?: string): AgentTask | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated: AgentTask = {
      ...existing,
      status,
      summary: summary ?? existing.summary,
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, updated);
    return updated;
  }

  getActiveTasks(): AgentTask[] {
    return Array.from(this.tasks.values()).filter(
      (t) =>
        t.status === 'RECEIVED' ||
        t.status === 'UNDERSTANDING' ||
        t.status === 'PLANNING' ||
        t.status === 'AWAITING_CONFIRMATION' ||
        t.status === 'EXECUTING' ||
        t.status === 'VERIFYING'
    );
  }

  clearForTesting(): void {
    this.tasks.clear();
  }
}
