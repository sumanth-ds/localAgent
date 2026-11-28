import type { AgentTask, TaskStatus } from '../contracts/AgentTask';
import type { PersistentTaskContext } from '../contracts/TaskContext';
import { DatabaseClient } from '../../storage/DatabaseClient';
import { Logger } from '../../diagnostics/Logger';

/**
 * Persistent-backed registry of active and recent tasks & task contexts.
 * Never logs or persists raw message bodies or email contents in diagnostics.
 */
export class ExecutionRegistry {
  private static instance: ExecutionRegistry | null = null;
  private tasks = new Map<string, AgentTask>();
  private contexts = new Map<string, PersistentTaskContext>();
  private hydrated = false;

  static getInstance(): ExecutionRegistry {
    if (!this.instance) {
      this.instance = new ExecutionRegistry();
    }
    return this.instance;
  }

  async hydrateFromDatabase(): Promise<void> {
    try {
      const db = DatabaseClient.getInstance();
      const [storedTasks, storedContexts] = await Promise.all([
        db.listAgentTasks(),
        db.listTaskContexts(),
      ]);
      for (const task of storedTasks) {
        this.tasks.set(task.taskId, task);
      }
      for (const ctx of storedContexts) {
        this.contexts.set(ctx.taskId, ctx);
      }
      this.hydrated = true;
    } catch (err) {
      Logger.warn('ExecutionRegistry', 'Failed to hydrate tasks from database', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  isHydrated(): boolean {
    return this.hydrated;
  }

  save(task: AgentTask): void {
    const updated: AgentTask = {
      ...task,
      updatedAt: Date.now(),
    };
    this.tasks.set(task.taskId, updated);
    void DatabaseClient.getInstance()
      .saveAgentTask(updated)
      .catch((err) => {
        Logger.warn('ExecutionRegistry', 'Failed to persist AgentTask', {
          taskId: task.taskId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  async saveAndFlush(task: AgentTask): Promise<void> {
    const updated: AgentTask = {
      ...task,
      updatedAt: Date.now(),
    };
    this.tasks.set(task.taskId, updated);
    await DatabaseClient.getInstance().saveAgentTask(updated);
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
    this.save(updated);
    return updated;
  }

  getActiveTasks(): AgentTask[] {
    return Array.from(this.tasks.values()).filter(
      (t) =>
        t.status === 'RECEIVED' ||
        t.status === 'UNDERSTANDING' ||
        t.status === 'PLANNING' ||
        t.status === 'AWAITING_CONFIRMATION' ||
        t.status === 'AWAITING_USER_INPUT' ||
        t.status === 'EXECUTING' ||
        t.status === 'WAITING_FOR_OBSERVATION' ||
        t.status === 'VERIFYING' ||
        t.status === 'RESUMING'
    );
  }

  async saveTaskContext(context: PersistentTaskContext): Promise<void> {
    const updated: PersistentTaskContext = {
      ...context,
      updatedAt: Date.now(),
    };
    this.contexts.set(context.taskId, updated);
    await DatabaseClient.getInstance().saveTaskContext(updated);
  }

  getTaskContext(taskId: string): PersistentTaskContext | undefined {
    return this.contexts.get(taskId);
  }

  async getActiveTaskContext(): Promise<PersistentTaskContext | undefined> {
    if (!this.hydrated) {
      await this.hydrateFromDatabase();
    }
    const activeStatuses = new Set<TaskStatus>([
      'WAITING_FOR_USER_COMMAND',
      'EXECUTING',
      'WAITING_FOR_OBSERVATION',
      'VERIFYING',
      'AWAITING_CONFIRMATION',
      'AWAITING_USER_INPUT',
      'PLANNING',
      'RESUMING',
    ]);
    const candidates = Array.from(this.contexts.values())
      .filter((c) => activeStatuses.has(c.status))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return candidates[0];
  }

  async getLatestPausedTaskContext(): Promise<PersistentTaskContext | undefined> {
    if (!this.hydrated) {
      await this.hydrateFromDatabase();
    }
    const paused = Array.from(this.contexts.values())
      .filter((c) => c.status === 'PAUSED')
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return paused[0];
  }

  clearForTesting(): void {
    this.tasks.clear();
    this.contexts.clear();
    this.hydrated = false;
  }
}
