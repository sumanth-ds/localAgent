import type { SkillId, AgentSkill } from '../../types/skills';
import type { AgentTool } from '../../types/tools';

export type ToolSkillContract = Pick<AgentSkill, 'id' | 'name' | 'supportedActions'>;

export interface ToolActionManifestEntry {
  skillId: SkillId;
  action: string;
  aliases: string[];
  parameterDescription?: string;
  timeoutMs: number;
}

const ACTION_DEFINITIONS: Array<Omit<ToolActionManifestEntry, 'timeoutMs'>> = [
  { skillId: 'notes', action: 'create', aliases: ['note', 'notes', 'create_note', 'save_note', 'add_note'], parameterDescription: '{"title": string, "content": string}' },
  { skillId: 'notes', action: 'list', aliases: ['list_notes', 'view_notes'], parameterDescription: '{}' },
  { skillId: 'notes', action: 'search', aliases: ['search_notes', 'find_note'], parameterDescription: '{"query": string}' },
  { skillId: 'notes', action: 'rewrite', aliases: ['rewrite_note'], parameterDescription: '{"id"?: string, "content"?: string, "operation"?: string, "instruction"?: string}; returns a preview and never changes the saved original' },
  { skillId: 'notes', action: 'summarize', aliases: ['summarize_note'], parameterDescription: '{"id"?: string, "content"?: string}; returns a preview and never changes the saved original' },
  { skillId: 'tasks', action: 'create', aliases: ['create_task'], parameterDescription: '{"title": string, "priority": "low"|"medium"|"high"|"urgent"}' },
  { skillId: 'reminders', action: 'create', aliases: ['create_reminder', 'reminder_create'], parameterDescription: '{"title": string, "dueTime": string, "recurrence"?: "none"|"daily"|"weekdays"|"weekly"|"monthly", "leadTimeMinutes"?: number, "priority"?: "low"|"normal"|"high"}' },
  { skillId: 'reminders', action: 'list', aliases: ['list_reminders'], parameterDescription: '{"includeCompleted"?: boolean}' },
  { skillId: 'reminders', action: 'snooze', aliases: ['snooze_reminder'], parameterDescription: '{"id"?: string, "minutes"?: number}' },
  { skillId: 'reminders', action: 'complete', aliases: ['complete_reminder'], parameterDescription: '{"id"?: string}' },
  { skillId: 'reminders', action: 'cancel', aliases: ['cancel_reminder'], parameterDescription: '{"id": string}' },
  { skillId: 'calculator', action: 'calculate', aliases: ['calculate'], parameterDescription: '{"expression": string}' },
  { skillId: 'calendar', action: 'create', aliases: ['create_calendar_event'], parameterDescription: '{"title": string, "time": string, "durationMinutes"?: number, "location"?: string, "recurrence"?: "none"|"daily"|"weekdays"|"weekly"|"monthly", "leadTimeMinutes"?: number}' },
  { skillId: 'calendar', action: 'list', aliases: ['list_calendar_events', 'get_calendar_events'], parameterDescription: '{"range"?: "today"|"week"|"upcoming"|"all"}' },
  { skillId: 'calendar', action: 'update', aliases: ['update_calendar_event'], parameterDescription: '{"eventId"?: string, "title"?: string, "time"?: string, "location"?: string, "leadTimeMinutes"?: number}' },
  { skillId: 'calendar', action: 'cancel', aliases: ['cancel_calendar_event'], parameterDescription: '{"eventId"?: string, "title"?: string}' },
  { skillId: 'contacts', action: 'search', aliases: ['search_contacts'], parameterDescription: '{"query": string}' },
  { skillId: 'file_search', action: 'search', aliases: ['search_files'], parameterDescription: '{"query": string}' },
  { skillId: 'document_summary', action: 'summarize', aliases: ['summarize_doc'], parameterDescription: '{"content": string}' },
  { skillId: 'translation', action: 'translate', aliases: ['translate_text'], parameterDescription: '{"text": string, "targetLanguage": string}' },
  { skillId: 'writing_assistant', action: 'rewrite', aliases: ['rewrite_text'], parameterDescription: '{"text": string, "style": string, "operation"?: "REWRITE"|"REPHRASE"|"GRAMMAR_FIX"|"PROFESSIONALIZE"|"SIMPLIFY"|"EXPAND"|"SHORTEN", "instruction"?: string}' },
  { skillId: 'meeting_notes', action: 'structure', aliases: ['meeting_notes'], parameterDescription: '{"transcript": string}' },
  { skillId: 'personal_memory', action: 'save', aliases: ['save_memory'], parameterDescription: '{"fact": string}' },
  { skillId: 'device_commands', action: 'torch', aliases: ['toggle_torch'], parameterDescription: '{"enabled": boolean}' },
  { skillId: 'device_commands', action: 'battery', aliases: ['get_battery'], parameterDescription: '{}' },
  { skillId: 'email', action: 'compose', aliases: ['compose_email', 'email_compose'], parameterDescription: 'Opens a draft for review; never sends it. Parameters: {"to": string, "subject": string, "body": string, "refineBody"?: boolean, "refinementInstruction"?: string}. Recipient and subject are never passed to body refinement. Requires explicit confirmation.' },
];

const NATIVE_TOOL_DEFINITIONS = [
  {
    name: 'set_alarm',
    canonicalId: 'native.set_alarm',
    skillId: 'device_commands' as const,
    aliases: ['setAlarm'],
    parameterDescription: '{"hour": number (0-23), "minutes": number (0-59), "label": string}',
    timeoutMs: 10000,
  },
];

export interface NativeToolManifestEntry {
  name: string;
  canonicalId: string;
  skillId: SkillId;
  aliases: string[];
  parameterDescription: string;
  timeoutMs: number;
}

export function getNativeToolManifest(tools: readonly AgentTool[]): NativeToolManifestEntry[] {
  const registered = new Set(tools.map((tool) => tool.name));
  return NATIVE_TOOL_DEFINITIONS
    .filter((entry) => registered.has(entry.name))
    .map((entry) => ({ ...entry }));
}

export function getToolActionManifest(skills: readonly ToolSkillContract[]): ToolActionManifestEntry[] {
  const supportedActions = new Map(skills.map((skill) => [skill.id, new Set(skill.supportedActions)]));
  const entries = ACTION_DEFINITIONS
    .filter((entry) => supportedActions.get(entry.skillId)?.has(entry.action))
    .map((entry) => ({ ...entry, timeoutMs: entry.skillId === 'email' ? 15000 : 10000 }));

  for (const skill of skills) {
    for (const action of skill.supportedActions) {
      if (!entries.some((entry) => entry.skillId === skill.id && entry.action === action)) {
        entries.push({ skillId: skill.id, action, aliases: [], timeoutMs: 10000 });
      }
    }
  }
  return entries;
}

export function canonicalToolId(skillId: SkillId, action: string): string {
  return `${skillId}.${action}`;
}

export function resolveNativeTool(requestedName: string, tools: readonly AgentTool[]): AgentTool | null {
  const normalized = requestedName.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  const nativeManifest = getNativeToolManifest(tools);
  const entry = nativeManifest.find((item) =>
    item.canonicalId === normalized || item.name === normalized || item.aliases.some((alias) =>
      alias.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase() === normalized)
  );
  return entry ? tools.find((tool) => tool.name === entry.name) ?? null : null;
}

export function resolveSkillAction(
  requestedName: string,
  params: Record<string, unknown>,
  skills: readonly ToolSkillContract[],
): ToolActionManifestEntry | null {
  const normalized = requestedName.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  const manifest = getToolActionManifest(skills);
  const explicitAction = typeof params.action === 'string' ? params.action.trim().toLowerCase() : '';

  if (normalized === 'run_skill') {
    const skillId = params.skillId;
    if (typeof skillId !== 'string' || !explicitAction) return null;
    return manifest.find((entry) => entry.skillId === skillId && entry.action === explicitAction) ?? null;
  }

  const direct = manifest.find((entry) => canonicalToolId(entry.skillId, entry.action) === normalized);
  if (direct) return direct;

  const skillName = normalized.replace(/_/g, ' ');
  const matchingSkill = skills.find((skill) => skill.id.replace(/_/g, ' ') === skillName || skill.name.toLowerCase() === skillName);
  if (matchingSkill && explicitAction) {
    return manifest.find((entry) => entry.skillId === matchingSkill.id && entry.action === explicitAction) ?? null;
  }

  const aliases = manifest.filter((entry) => entry.aliases.includes(normalized));
  if (aliases.length === 1) return aliases[0];
  if (aliases.length > 1) return null;

  if (!matchingSkill || !explicitAction) return null;
  return manifest.find((entry) => entry.skillId === matchingSkill.id && entry.action === explicitAction) ?? null;
}
