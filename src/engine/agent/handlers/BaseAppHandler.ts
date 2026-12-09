import type {
  AppTarget,
  ActionDetails,
  ContactCandidate,
  ExecutionEvidenceLevel,
} from '../../../types/agentControl';

export interface HandlerResult {
  success: boolean;
  message: string;
  fallbackOccurred?: boolean;
  openedUrl?: string;
  handedOff?: boolean;
  handedOffApp?: string;
  evidenceLevel?: ExecutionEvidenceLevel;
  needsSelection?: boolean;
  candidates?: ContactCandidate[];
  permissionRequired?: string[];
  errorCode?: string;
  data?: unknown;
}

export abstract class BaseAppHandler {
  abstract readonly app: AppTarget;

  abstract handle(action: string, details: ActionDetails): Promise<HandlerResult>;
}
