import type { AgentSkill, SkillId } from '../../types/skills';
import type { AgentTool } from '../../types/tools';
import { canonicalToolId, getNativeToolManifest, getToolActionManifest } from './ToolManifest';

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
  nativeTools: readonly AgentTool[] = [],
): string {
  const relevantSkills = userInput === undefined
    ? [...skills]
    : findRelevantSkills(userInput, skills).slice(0, 4);
  if (relevantSkills.length === 0) {
    return 'No tools are available for this request. Respond conversationally and do not invent tool calls.';
  }

  const relevantSkillIds = new Set(relevantSkills.map((skill) => skill.id));
  const actions = getToolActionManifest(relevantSkills as Array<Pick<AgentSkill, 'id' | 'name' | 'supportedActions'>>);
  const signatures = actions.map((entry) =>
    `- ${entry.aliases[0] || entry.action}: canonical ID ${canonicalToolId(entry.skillId, entry.action)}${entry.aliases.length > 1 ? `; aliases: ${entry.aliases.slice(1).join(', ')}` : ''}; ${entry.parameterDescription || 'Use the parameters required by the action.'}`
  );
  const nativeSignatures = getNativeToolManifest(nativeTools)
    .filter((entry) => relevantSkillIds.has(entry.skillId))
    .map((entry) => `- ${entry.name}: canonical ID ${entry.canonicalId}; aliases: ${entry.aliases.join(', ')}; ${entry.parameterDescription}`);
  const skillActions = relevantSkills
    .map((skill) => `${skill.id}: ${skill.supportedActions.join(', ')} — ${skill.description}`)
    .join('\n');

  return `${[...signatures, ...nativeSignatures].join('\n')}\n- run_skill: Runs a registered local skill. Parameters: {"skillId": one listed below, "action": a supported action, "params": object matching that skill's input}. Use this for listed skills when intent needs language understanding. Never guess missing required data.\nRegistered skills (only these IDs/actions are allowed):\n${skillActions}`;
}
