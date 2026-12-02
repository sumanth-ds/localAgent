import type { IModelRuntime } from '../ai/IModelRuntime';
import type { SkillId } from '../../types/skills';
import { SkillRegistry } from './SkillRegistry';

export interface DeterministicSkillHint {
  skillId: SkillId;
  action: string;
  params: Record<string, unknown>;
}

export type SkillReasoningOutcome =
  | {
      matched: true;
      skillId: SkillId;
      action: string;
      params: Record<string, unknown>;
      confidence: number;
    }
  | {
      matched: false;
      confidence: number;
    };

export interface SkillQueryReasonerOptions {
  signal?: AbortSignal;
  now?: Date;
  fallbackHint?: DeterministicSkillHint | null;
  minConfidence?: number;
  maxTokens?: number;
}

const DEFAULT_MIN_CONFIDENCE = 0.55;
const DEFAULT_MAX_TOKENS = 220;

const ACTION_ALIASES: Record<string, string> = {
  add: 'create',
  new: 'create',
  save: 'create',
  show: 'list',
  get: 'list',
  find: 'search',
  remove: 'delete',
  done: 'complete',
  finish: 'complete',
};

const SKILL_PARAM_HINTS: Partial<Record<SkillId, string>> = {
  notes: 'title, content, category("note"|"task"|"meeting"), priority("low"|"medium"|"high"), dueDate, tags, query, checklist',
  tasks: 'title, priority("low"|"medium"|"high"), dueDate, query, id',
  meeting_notes: 'transcript, title, autoCreateTasks',
  reminders: 'title, dueTime, recurrence("none"|"daily"|"weekdays"|"weekly"|"monthly"), leadTimeMinutes, minutes, query',
  calendar: 'title, startTime, endTime, durationMinutes, location, recurrence, leadTimeMinutes, query',
  calculator: 'expression',
  email: 'to, subject, body',
  phone: 'contact, phoneNumber',
  sms: 'contact, phoneNumber, message',
  whatsapp: 'contact, phoneNumber, message',
  device_commands: 'enabled, level, target',
  file_search: 'query',
  contacts: 'query, name',
  document_summary: 'text, content',
  translation: 'text, targetLanguage',
  writing_assistant: 'text, tone, instruction',
  personal_memory: 'fact, query',
};

const POTENTIAL_SKILL_PATTERN =
  /\b(note|notes|jot|write down|task|tasks|todo|to-do|meeting|standup|remind|reminder|reminders|calendar|schedule|event|appointment|agenda|reschedule|cancel|snooze|calculate|compute|email|mail|call|dial|text|sms|whatsapp|message|contact|file|document|summarize|summary|translate|rewrite|proofread|remember|memory|forget|torch|flashlight|wifi|bluetooth|brightness|volume|notification|notifications)\b/i;

/**
 * Uses the active on-device LLM runtime to semantically understand a user's
 * natural-language skill query and extract structured { skillId, action, params }
 * before SkillRegistry executes the skill.
 */
export class SkillQueryReasoner {
  /**
   * Fast pre-filter so general chat/knowledge questions don't incur an extra
   * LLM round-trip before streaming chat begins.
   */
  public static isPotentialSkillQuery(utterance: string): boolean {
    return POTENTIAL_SKILL_PATTERN.test(utterance);
  }
  /**
   * Builds a compact catalog of registered skills for the LLM prompt.
   */
  public static buildSkillCatalogSummary(): string {
    const skills = SkillRegistry.getInstance().getAllSkills();
    return skills
      .map((s) => {
        const actions = s.supportedActions.join('|');
        const paramHint = SKILL_PARAM_HINTS[s.id] ? ` params:[${SKILL_PARAM_HINTS[s.id]}]` : '';
        return `- ${s.id} (${s.name}): actions=[${actions}]${paramHint}`;
      })
      .join('\n');
  }

  /**
   * Parses raw LLM output into a validated SkillReasoningOutcome, or null if
   * the output is malformed, references an unknown skill/action, or is below confidence.
   */
  public static parseResponse(
    rawOutput: string,
    minConfidence: number = DEFAULT_MIN_CONFIDENCE
  ): SkillReasoningOutcome | null {
    const cleaned = rawOutput
      .replace(/```json\s*/gi, '')
      .replace(/```\s*/g, '')
      .trim();

    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return null;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const confidence =
      typeof record.confidence === 'number' && Number.isFinite(record.confidence)
        ? Math.max(0, Math.min(1, record.confidence))
        : 0.75;

    if (record.matched === false || record.skillId === null || record.skillId === '') {
      return { matched: false, confidence };
    }

    if (confidence < minConfidence) {
      return null;
    }

    const rawSkillId = typeof record.skillId === 'string' ? record.skillId.trim() : '';
    if (!rawSkillId) return null;

    const registry = SkillRegistry.getInstance();
    const skill = registry.getSkill(rawSkillId as SkillId);
    if (!skill) return null;

    const rawAction = typeof record.action === 'string' ? record.action.trim() : '';
    let resolvedAction = rawAction;
    if (!skill.supportedActions.includes(resolvedAction)) {
      const aliased = ACTION_ALIASES[resolvedAction.toLowerCase()];
      if (aliased && skill.supportedActions.includes(aliased)) {
        resolvedAction = aliased;
      } else if (!resolvedAction && skill.supportedActions.length > 0) {
        resolvedAction = skill.supportedActions[0];
      } else {
        return null;
      }
    }

    const params =
      record.params && typeof record.params === 'object' && !Array.isArray(record.params)
        ? (record.params as Record<string, unknown>)
        : {};

    return {
      matched: true,
      skillId: skill.id,
      action: resolvedAction,
      params,
      confidence,
    };
  }

  /**
   * Uses the provided LLM runtime to understand the user's query for skills.
   * Returns null when the runtime is not ready, aborted, or fails to produce valid JSON.
   */
  public static async understand(
    utterance: string,
    runtime: IModelRuntime,
    options: SkillQueryReasonerOptions = {}
  ): Promise<SkillReasoningOutcome | null> {
    const trimmed = utterance.trim();
    if (!trimmed) return null;
    if (options.signal?.aborted) return null;
    if (!runtime.isReady()) return null;

    const now = options.now ?? new Date();
    const catalog = this.buildSkillCatalogSummary();
    const hintLine = options.fallbackHint
      ? `\nHeuristic hint (verify or override if inaccurate): ${JSON.stringify(options.fallbackHint)}`
      : '';

    const systemPrompt = [
      'You are an on-device skill query understanding engine.',
      'Analyze the user query and decide whether it maps to one of the local skills below.',
      'Return ONLY a single valid JSON object with no markdown or explanation:',
      '{"matched":boolean,"skillId":string|null,"action":string|null,"params":object,"confidence":number}',
      'Rules:',
      '1. Use {"matched":false,"skillId":null,"action":null,"params":{},"confidence":0.9} for general chat/questions that do not invoke a skill.',
      '2. Only pick skillId and action from the registered skills list.',
      '3. For notes/tasks/meeting notes, use skillId "notes" with category "note", "task", or "meeting".',
      '4. Resolve relative dates/times using Current Local Time.',
      `Current Local Time: ${now.toISOString()} (${now.toString()})`,
      'Registered Skills:',
      catalog + hintLine,
    ].join('\n');

    const prompt = `<|im_start|>system\n${systemPrompt}<|im_end|>\n<|im_start|>user\n${trimmed}<|im_end|>\n<|im_start|>assistant\n`;

    try {
      const responseText = await runtime.generate(prompt, {
        temperature: 0.1,
        maxTokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
        signal: options.signal,
      });

      if (options.signal?.aborted) return null;
      return this.parseResponse(responseText, options.minConfidence ?? DEFAULT_MIN_CONFIDENCE);
    } catch {
      return null;
    }
  }
}
