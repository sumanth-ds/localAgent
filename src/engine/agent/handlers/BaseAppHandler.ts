import type { AppTarget, ActionDetails } from '../../../types/agentControl';

export interface HandlerResult {
  success: boolean;
  message: string;
  fallbackOccurred?: boolean;
  openedUrl?: string;
  data?: unknown;
}

export abstract class BaseAppHandler {
  abstract readonly app: AppTarget;

  abstract handle(action: string, details: ActionDetails): Promise<HandlerResult>;
}
