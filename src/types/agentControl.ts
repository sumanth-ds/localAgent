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
  | 'UNDERSTANDING'
  | 'INTENT_DETECTED'
  | 'CONFIRMATION_REQUIRED'
  | 'EXECUTING'
  | 'SUCCESS'
  | 'CANCELLED'
  | 'FAILED'
  | 'RECOVERY';

export interface ActionDetails {
  contact?: string;
  phone?: string;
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
