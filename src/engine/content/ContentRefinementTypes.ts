export type RefinementDecision = 'NOT_REQUIRED' | 'OPTIONAL' | 'REQUIRED' | 'USER_REQUESTED';

export type ContentOperation =
  | 'REWRITE'
  | 'REPHRASE'
  | 'SUMMARIZE'
  | 'TRANSLATE'
  | 'GRAMMAR_FIX'
  | 'PROFESSIONALIZE'
  | 'SIMPLIFY'
  | 'EXPAND'
  | 'SHORTEN';

export type ContentRefinementMode = 'NONE' | 'OPTIONAL' | 'REQUIRED';

export type RefinementDecisionReason =
  | 'USER_REQUESTED'
  | 'SKILL_POLICY'
  | 'TRANSFORMATION_REQUIRED'
  | 'NOT_NEEDED'
  | 'DETERMINISTIC_SUFFICIENT';

export interface ContentRefinementPolicy {
  skillId: string;
  operation: string;
  defaultMode: ContentRefinementMode;
  allowUserOverride: boolean;
  preserveOriginal: boolean;
}

export interface RefinementDecisionResult {
  decision: RefinementDecision;
  required: boolean;
  reason: RefinementDecisionReason;
  skillId: string;
  operation: ContentOperation;
  estimatedCost?: number;
  estimatedLatency?: number;
}

export interface ContentTransformation {
  original: string;
  transformed: string;
  operation: ContentOperation;
  model?: string;
  timestamp: number;
  changed: boolean;
}

export interface ContentRefinementResult {
  transformation: ContentTransformation;
  decision: RefinementDecisionResult;
  status: 'transformed' | 'unchanged' | 'fallback';
  error?: string;
}

export interface ContentRefinementRequest {
  skillId: string;
  action: string;
  operation: ContentOperation;
  content: string;
  instruction: string;
  userRequested?: boolean;
}
