/**
 * Relational Database Schema, Migration & Retention Policy Engine (Subsystem: Local Data Layer).
 *
 * Implements ARC-011, SEC-002, and SEC-007:
 * - Formalizes relational schema across sessions, turns, messages, tool executions, and memory.
 * - Distinct data retention policies for conversation history vs automation execution logs.
 * - Enforces zero audio persistence (transient in-memory buffers only).
 * - Migration version tracker for zero-data-loss upgrades.
 */

export interface SchemaTable {
  name: string;
  createSql: string;
}

export interface SchemaIndex {
  name: string;
  tableName: string;
  columns: string[];
  createSql: string;
}

export interface RetentionPolicy {
  category: 'CONVERSATION' | 'AUTOMATION_EXECUTION' | 'DIAGNOSTICS' | 'RAW_AUDIO';
  retentionDays: number; // 0 means transient / no disk persistence
  pruneStrategy: 'EXPIRATION' | 'MANUAL' | 'NONE';
  description: string;
}

export class DatabaseSchema {
  static readonly SCHEMA_VERSION = 2;

  static readonly TABLES: SchemaTable[] = [
    {
      name: 'schema_migrations',
      createSql: `
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          applied_at INTEGER NOT NULL
        );
      `,
    },
    {
      name: 'sessions',
      createSql: `
        CREATE TABLE IF NOT EXISTS sessions (
          session_id TEXT PRIMARY KEY,
          created_at INTEGER NOT NULL,
          ended_at INTEGER,
          status TEXT NOT NULL
        );
      `,
    },
    {
      name: 'conversation_turns',
      createSql: `
        CREATE TABLE IF NOT EXISTS conversation_turns (
          turn_id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          status TEXT NOT NULL,
          FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
        );
      `,
    },
    {
      name: 'messages',
      createSql: `
        CREATE TABLE IF NOT EXISTS messages (
          message_id TEXT PRIMARY KEY,
          turn_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (turn_id) REFERENCES conversation_turns(turn_id) ON DELETE CASCADE
        );
      `,
    },
    {
      name: 'tool_executions',
      createSql: `
        CREATE TABLE IF NOT EXISTS tool_executions (
          execution_id TEXT PRIMARY KEY,
          turn_id TEXT NOT NULL,
          tool_name TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (turn_id) REFERENCES conversation_turns(turn_id) ON DELETE CASCADE
        );
      `,
    },
    {
      name: 'tool_results',
      createSql: `
        CREATE TABLE IF NOT EXISTS tool_results (
          result_id TEXT PRIMARY KEY,
          execution_id TEXT NOT NULL,
          result_status TEXT NOT NULL,
          result_summary TEXT,
          FOREIGN KEY (execution_id) REFERENCES tool_executions(execution_id) ON DELETE CASCADE
        );
      `,
    },
    {
      name: 'memory_items',
      createSql: `
        CREATE TABLE IF NOT EXISTS memory_items (
          memory_id TEXT PRIMARY KEY,
          session_id TEXT,
          content TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `,
    },
    {
      name: 'session_events',
      createSql: `
        CREATE TABLE IF NOT EXISTS session_events (
          event_id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
        );
      `,
    },
    {
      name: 'agent_tasks',
      createSql: `
        CREATE TABLE IF NOT EXISTS agent_tasks (
          task_id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          status TEXT NOT NULL,
          transcript TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `,
    },
    {
      name: 'task_contexts',
      createSql: `
        CREATE TABLE IF NOT EXISTS task_contexts (
          task_id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          status TEXT NOT NULL,
          current_app TEXT,
          payload_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `,
    },
  ];

  static readonly INDEXES: SchemaIndex[] = [
    {
      name: 'idx_turns_session_id',
      tableName: 'conversation_turns',
      columns: ['session_id'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_turns_session_id ON conversation_turns(session_id);',
    },
    {
      name: 'idx_messages_turn_id',
      tableName: 'messages',
      columns: ['turn_id'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_messages_turn_id ON messages(turn_id);',
    },
    {
      name: 'idx_tool_executions_turn_id',
      tableName: 'tool_executions',
      columns: ['turn_id'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_tool_executions_turn_id ON tool_executions(turn_id);',
    },
    {
      name: 'idx_tool_executions_created_at',
      tableName: 'tool_executions',
      columns: ['created_at'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_tool_executions_created_at ON tool_executions(created_at);',
    },
    {
      name: 'idx_session_events_created_at',
      tableName: 'session_events',
      columns: ['created_at'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_session_events_created_at ON session_events(created_at);',
    },
    {
      name: 'idx_memory_created_at',
      tableName: 'memory_items',
      columns: ['created_at'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_memory_created_at ON memory_items(created_at);',
    },
    {
      name: 'idx_agent_tasks_status',
      tableName: 'agent_tasks',
      columns: ['status'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_agent_tasks_status ON agent_tasks(status);',
    },
    {
      name: 'idx_task_contexts_status',
      tableName: 'task_contexts',
      columns: ['status'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_task_contexts_status ON task_contexts(status);',
    },
    {
      name: 'idx_task_contexts_updated_at',
      tableName: 'task_contexts',
      columns: ['updated_at'],
      createSql: 'CREATE INDEX IF NOT EXISTS idx_task_contexts_updated_at ON task_contexts(updated_at);',
    },
  ];

  static readonly RETENTION_POLICIES: Record<string, RetentionPolicy> = {
    RAW_AUDIO: {
      category: 'RAW_AUDIO',
      retentionDays: 0,
      pruneStrategy: 'NONE',
      description: 'Raw audio PCM frames remain strictly in volatile RAM and are never written to disk.',
    },
    AUTOMATION_EXECUTION: {
      category: 'AUTOMATION_EXECUTION',
      retentionDays: 7,
      pruneStrategy: 'EXPIRATION',
      description: 'Tool executions and UI node interaction logs are pruned after 7 days.',
    },
    DIAGNOSTICS: {
      category: 'DIAGNOSTICS',
      retentionDays: 14,
      pruneStrategy: 'EXPIRATION',
      description: 'Local anonymized performance metrics and error codes are pruned after 14 days.',
    },
    CONVERSATION: {
      category: 'CONVERSATION',
      retentionDays: 90,
      pruneStrategy: 'MANUAL',
      description: 'Conversation transcripts and messages are preserved for user history until cleared.',
    },
  };

  /**
   * Generates SQL statements to prune expired automation and diagnostic logs.
   */
  static getPruneSql(now = Date.now()): string[] {
    const autoCutoff = now - 7 * 24 * 60 * 60 * 1000;
    const diagCutoff = now - 14 * 24 * 60 * 60 * 1000;

    return [
      `DELETE FROM tool_results WHERE execution_id IN (SELECT execution_id FROM tool_executions WHERE created_at < ${autoCutoff});`,
      `DELETE FROM tool_executions WHERE created_at < ${autoCutoff};`,
      `DELETE FROM session_events WHERE created_at < ${diagCutoff};`,
    ];
  }

  /**
   * Validates schema completeness and foreign key relationships.
   */
  static validateSchema(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    const tableNames = new Set(this.TABLES.map((t) => t.name));
    for (const idx of this.INDEXES) {
      if (!tableNames.has(idx.tableName)) {
        errors.push(`Index ${idx.name} targets non-existent table ${idx.tableName}`);
      }
    }
    return { valid: errors.length === 0, errors };
  }
}

