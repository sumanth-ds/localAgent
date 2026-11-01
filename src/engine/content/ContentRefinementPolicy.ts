import type {
  ContentOperation,
  ContentRefinementPolicy,
  RefinementDecisionResult,
} from './ContentRefinementTypes';

export const CONTENT_REFINEMENT_POLICIES: readonly ContentRefinementPolicy[] = [
  { skillId: 'email', operation: 'compose', defaultMode: 'OPTIONAL', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'email', operation: 'send', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
  { skillId: 'notes', operation: 'create', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
  { skillId: 'notes', operation: 'rewrite', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'notes', operation: 'summarize', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'document_summary', operation: 'summarize', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'document_summary', operation: 'rewrite', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'meeting_notes', operation: 'structure', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'translation', operation: 'translate', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'writing_assistant', operation: 'rewrite', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'writing_assistant', operation: 'proofread', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'writing_assistant', operation: 'draft', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'message', operation: 'send', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
  { skillId: 'message', operation: 'rewrite', defaultMode: 'REQUIRED', allowUserOverride: true, preserveOriginal: true },
  { skillId: 'reminders', operation: 'create', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
  { skillId: 'file', operation: 'delete', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
  { skillId: 'file', operation: 'rename', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
  { skillId: 'calendar', operation: 'create', defaultMode: 'NONE', allowUserOverride: false, preserveOriginal: true },
];

const TRANSFORMATION_OPERATIONS = new Set<ContentOperation>([
  'REWRITE',
  'REPHRASE',
  'SUMMARIZE',
  'TRANSLATE',
  'GRAMMAR_FIX',
  'PROFESSIONALIZE',
  'SIMPLIFY',
  'EXPAND',
  'SHORTEN',
]);

export function normalizeContentOperation(operation: string): ContentOperation {
  const normalized = operation.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const aliases: Record<string, ContentOperation> = {
    rewrite: 'REWRITE',
    rephrase: 'REPHRASE',
    summarize: 'SUMMARIZE',
    summary: 'SUMMARIZE',
    translate: 'TRANSLATE',
    translation: 'TRANSLATE',
    grammar_fix: 'GRAMMAR_FIX',
    proofread: 'GRAMMAR_FIX',
    correct_grammar: 'GRAMMAR_FIX',
    professionalize: 'PROFESSIONALIZE',
    professional: 'PROFESSIONALIZE',
    simplify: 'SIMPLIFY',
    expand: 'EXPAND',
    shorten: 'SHORTEN',
    shorter: 'SHORTEN',
    make_shorter: 'SHORTEN',
    concise: 'SHORTEN',
  };
  return aliases[normalized] || 'REWRITE';
}

export function decideContentRefinement(input: {
  skillId: string;
  action: string;
  operation: ContentOperation;
  content: string;
  userRequested?: boolean;
}): RefinementDecisionResult {
  const policy = CONTENT_REFINEMENT_POLICIES.find(
    (item) => item.skillId === input.skillId && item.operation === input.action,
  );
  const explicitlyRequested = input.userRequested === true;
  const policyAllowsOverride = policy?.allowUserOverride ?? true;
  const estimate = Math.max(1, Math.ceil(input.content.length / 4));
  const metadata = {
    skillId: input.skillId,
    operation: input.operation,
    estimatedCost: estimate,
    estimatedLatency: estimate > 3000 ? 5000 : 1500,
  };

  if (!TRANSFORMATION_OPERATIONS.has(input.operation) || policy?.defaultMode === 'NONE') {
    return { ...metadata, decision: 'NOT_REQUIRED', required: false, reason: 'NOT_NEEDED' };
  }

  if (!input.userRequested) {
    return policy?.defaultMode === 'OPTIONAL'
      ? { ...metadata, decision: 'OPTIONAL', required: false, reason: 'NOT_NEEDED' }
      : { ...metadata, decision: 'NOT_REQUIRED', required: false, reason: 'NOT_NEEDED' };
  }

  if (explicitlyRequested && policyAllowsOverride && policy?.defaultMode === 'OPTIONAL') {
    return { ...metadata, decision: 'USER_REQUESTED', required: true, reason: 'USER_REQUESTED' };
  }

  if (policy?.defaultMode === 'REQUIRED') {
    return { ...metadata, decision: 'REQUIRED', required: true, reason: 'TRANSFORMATION_REQUIRED' };
  }

  if (policy?.defaultMode === 'OPTIONAL') {
    return { ...metadata, decision: 'OPTIONAL', required: false, reason: 'NOT_NEEDED' };
  }

  return { ...metadata, decision: 'NOT_REQUIRED', required: false, reason: 'NOT_NEEDED' };
}

export function isExplicitContentRefinementRequest(
  input: string,
  skillId: string,
  action: string,
): boolean {
  const command = input.split(/\n\nExtracted text from /i)[0];
  const text = command.split(/\b(?:saying|body|message)\s*[:=]/i)[0].toLowerCase();
  const explicitTransformation =
    /\b(?:rewrite|rephrase|proofread|improve|professionalize|simplify|shorten|expand|correct grammar|fix grammar|trim whitespace|remove extra spaces|normalize line endings|capitalize first letter|normalize punctuation)\b/i.test(text) ||
    /\b(?:write|draft|make)\b.{0,40}\b(?:professionally|professional|formally|formal|friendly|concisely|concise|shorter|simpler)\b/i.test(text);
  if (skillId === 'email' && action === 'compose') {
    return explicitTransformation;
  }
  if (action === 'translate') return /\btranslate\b/i.test(text);
  if (action === 'summarize') return /\b(?:summarize|summary)\b/i.test(text);
  if (action === 'structure' && skillId === 'meeting_notes') {
    return /\b(?:summarize|structure|organize|convert|turn)\b/i.test(text) &&
      /\b(?:meeting|transcript|minutes)\b/i.test(text);
  }
  if (action === 'draft') return /\b(?:draft|write|compose|create)\b/i.test(text);
  if (['rewrite', 'proofread'].includes(action)) return explicitTransformation;
  return false;
}

export function isRefinementOperation(value: string): value is ContentOperation {
  return TRANSFORMATION_OPERATIONS.has(value as ContentOperation);
}
