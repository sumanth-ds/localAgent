import type { SkillId } from '../../types/skills';

const TOOL_DISCOVERY_TERMS: Partial<Record<SkillId, string[]>> = {
  notes: ['note', 'notes', 'memo', 'notepad'],
  tasks: ['task', 'tasks', 'todo', 'to do', 'to-do'],
  reminders: ['reminder', 'reminders', 'remind', 'alert'],
  calculator: ['calculate', 'calculator', 'calculation', 'math', 'compute', 'arithmetic'],
  calendar: ['calendar', 'event', 'appointment', 'schedule'],
  contacts: ['contact', 'contacts', 'phone number', 'email address'],
  file_search: ['file', 'files', 'pdf', 'document', 'documents', 'downloads', 'folder'],
  document_summary: ['summarize', 'summary', 'document summary', 'pdf', 'document'],
  translation: ['translate', 'translation', 'language'],
  writing_assistant: ['rewrite', 'write', 'draft', 'compose', 'proofread', 'writing'],
  email: ['email', 'e-mail', 'send email', 'compose email', 'email draft'],
  agent_orchestrator: ['workflow', 'multi-step', 'multiple actions', 'sequence', 'then'],
  meeting_notes: ['meeting notes', 'meeting transcript', 'meeting summary', 'action items', 'transcript'],
  personal_memory: ['remember', 'memory', 'forget', 'what do you know about me'],
  device_commands: ['device', 'flashlight', 'torch', 'battery', 'volume', 'wifi', 'bluetooth', 'alarm', 'settings'],
  notifications: ['notification', 'notifications'],
  phone: ['call', 'phone', 'dial'],
  sms: ['sms', 'text', 'text message', 'message'],
  whatsapp: ['whatsapp', 'whats app'],
};

const TOOL_SIGNATURES: Array<{ skillId: SkillId; description: string }> = [
  { skillId: 'device_commands', description: '- set_alarm: Sets a device alarm. Parameters: {"hour": number (0-23), "minutes": number (0-59), "label": string}' },
  { skillId: 'device_commands', description: '- toggle_torch: Turns device flashlight on or off. Parameters: {"enabled": boolean (true/false)}' },
  { skillId: 'notes', description: '- create_note: Saves a note privately. Parameters: {"title": string, "content": string}' },
  { skillId: 'tasks', description: '- create_task: Creates a prioritized to-do task. Parameters: {"title": string, "priority": "low"|"medium"|"high"|"urgent"}' },
  { skillId: 'reminders', description: '- create_reminder: Schedules a reminder. Parameters: {"title": string, "dueTime": string}' },
  { skillId: 'calculator', description: '- calculate: Evaluates a math expression accurately. Parameters: {"expression": string}' },
  { skillId: 'calendar', description: '- create_calendar_event: Adds calendar event. Parameters: {"title": string, "time": string}' },
  { skillId: 'calendar', description: '- delete_calendar_event: Deletes an event (Tier 3). Parameters: {"eventId": string}' },
  { skillId: 'contacts', description: '- search_contacts: Finds phone/email. Parameters: {"query": string}' },
  { skillId: 'file_search', description: '- search_files: Searches local docs/PDFs. Parameters: {"query": string}' },
  { skillId: 'document_summary', description: '- summarize_doc: Summarizes text or document. Parameters: {"content": string}' },
  { skillId: 'translation', description: '- translate_text: Translates text. Parameters: {"text": string, "targetLanguage": string}' },
  { skillId: 'writing_assistant', description: '- rewrite_text: Elevates text style. Parameters: {"text": string, "style": "professional"|"casual"|"concise"}' },
  { skillId: 'email', description: '- compose_email: Opens a pre-filled email draft for review; never sends it. Parameters: {"to": string, "subject": string, "body": string}. Requires explicit confirmation.' },
  { skillId: 'agent_orchestrator', description: '- agent_orchestrator: Runs up to 8 low-risk steps in dependency order; steps needing confirmation are rejected before anything runs. Parameters: {"workflow": string, "steps": [{"id": string, "skillId": string, "action": string, "params": object, "dependsOn": string[]}]}' },
  { skillId: 'meeting_notes', description: '- meeting_notes: Structures discussion transcript into action items. Parameters: {"transcript": string}' },
  { skillId: 'personal_memory', description: '- save_memory: Remembers a personal fact. Parameters: {"fact": string}' },
  { skillId: 'device_commands', description: '- get_battery: Checks device battery status. Parameters: {}' },
];

function normalizeDiscoveryText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function includesDiscoveryTerm(input: string, term: string): boolean {
  const normalizedTerm = normalizeDiscoveryText(term);
  return normalizedTerm.length > 0 && ` ${input} `.includes(` ${normalizedTerm} `);
}

export function findRelevantSkills<T extends { id: SkillId; name: string }>(
  userInput: string,
  skills: readonly T[],
): T[] {
  const input = normalizeDiscoveryText(userInput);
  return skills.filter((skill) => {
    const terms = [
      skill.id.replace(/_/g, ' '),
      skill.name,
      ...TOOL_DISCOVERY_TERMS[skill.id] ?? [],
    ];
    return terms.some((term) => includesDiscoveryTerm(input, term));
  });
}

export function buildToolSchemasDescription<T extends {
  id: SkillId;
  name: string;
  supportedActions: string[];
  description: string;
}>(
  userInput: string | undefined,
  skills: readonly T[],
): string {
  const relevantSkills = userInput === undefined
    ? [...skills]
    : findRelevantSkills(userInput, skills).slice(0, 4);
  if (relevantSkills.length === 0) {
    return 'No tools are available for this request. Respond conversationally and do not invent tool calls.';
  }

  const relevantSkillIds = new Set(relevantSkills.map((skill) => skill.id));
  const signatures = TOOL_SIGNATURES
    .filter(({ skillId }) => relevantSkillIds.has(skillId))
    .map(({ description }) => description);
  const skillActions = relevantSkills
    .map((skill) => `${skill.id}: ${skill.supportedActions.join(', ')} — ${skill.description}`)
    .join('\n');

  return `${signatures.join('\n')}\n- run_skill: Runs a registered local skill. Parameters: {"skillId": one listed below, "action": a supported action, "params": object matching that skill's input}. Use this for the listed skills when intent needs language understanding. Never guess missing required data.\nRegistered skills (only these IDs/actions are allowed):\n${skillActions}`;
}
