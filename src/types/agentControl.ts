import type { SecurityTier } from './tools';

export type AppTarget =
  | 'youtube'
  | 'music'
  | 'google'
  | 'whatsapp'
  | 'telegram'
  | 'browser'
  | 'maps'
  | 'phone'
  | 'sms'
  | 'system';

export type RiskLevel = 'low' | 'medium' | 'high';

export type ActionExecutionState =
  | 'REQUESTED'
  | 'UNDERSTANDING'
  | 'INTENT_DETECTED'
  | 'AWAITING_SELECTION'
  | 'AWAITING_PERMISSION'
  | 'CONFIRMATION_REQUIRED'
  | 'ATTEMPTED'
  | 'EXECUTING'
  | 'HANDED_OFF'
  | 'COMPLETED'
  | 'SUCCESS'
  | 'CANCELLED'
  | 'FAILED'
  | 'RECOVERY';

export type ExecutionEvidenceLevel =
  | 'NONE'
  | 'ATTEMPTED'
  | 'HANDED_OFF'
  | 'VERIFIED_COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export interface ContactCandidate {
  id: string;
  contactId?: number;
  lookupKey?: string;
  name: string;
  phone: string;
  maskedPhone: string;
  phoneType?: string;
  phoneLabel?: string;
  matchType?: 'exact' | 'partial' | 'call_history' | 'fuzzy';
  matchScore?: number;
  priorScore?: number;
  score?: number;
}

export interface ActionDisambiguation {
  query: string;
  candidates: ContactCandidate[];
  selectedCandidate?: ContactCandidate;
}

export interface ActionDetails {
  contact?: string;
  phone?: string;
  phoneTypeHint?: string;
  lastCalledAt?: number;
  callStatus?: string;
  callDurationSeconds?: number;
  message?: string;
  query?: string;
  url?: string;
  packageName?: string;
  songOrArtist?: string;
  latitude?: number;
  longitude?: number;
  settingName?: string;
  enabled?: boolean;
  direction?: 'up' | 'down' | 'forward' | 'backward';
  index?: number;
  ordinal?: string;
  speaker?: boolean;
}

export type PendingActionExecutor = () => Promise<{
  success: boolean;
  message: string;
  handedOff?: boolean;
  handedOffApp?: string;
  evidenceLevel?: ExecutionEvidenceLevel;
  needsSelection?: boolean;
  candidates?: ContactCandidate[];
  permissionRequired?: string[];
  errorCode?: string;
}>;

export interface AgentActionPayload {
  id: string;
  app: AppTarget;
  action: string; // e.g. 'search_and_play', 'send_message', 'open', 'call'
  title: string; // Display title, e.g. "YouTube · Search & Play"
  subtitle?: string; // Display subtitle, e.g. '"Coldplay"'
  details: ActionDetails;
  riskLevel: RiskLevel;
  securityTier?: SecurityTier;
  state: ActionExecutionState;
  evidenceLevel?: ExecutionEvidenceLevel;
  handedOffApp?: string;
  disambiguation?: ActionDisambiguation;
  permissionRequired?: string[];
  sourcePath?: 'intent_router' | 'native_device' | 'skill_registry' | 'llm_tool';
  retryable?: boolean;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  errorMessage?: string;
  createdAt: number;
}

export interface AppCapability {
  id: AppTarget;
  displayName: string;
  packageName: string;
  supportedActions: string[];
  urlSchemes: string[];
  fallbackUrl?: string;
  requiresInstalledApp: boolean;
}

export interface AgentContextMemory {
  previousApp?: AppTarget;
  previousQuery?: string;
  previousContact?: string;
  previousPhone?: string;
  previousAction?: string;
  previousOrdinalIndex?: number;
  lastUpdated: number;
}
