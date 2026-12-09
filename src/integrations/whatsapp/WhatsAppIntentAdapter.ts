import { WhatsAppHandler } from '../../engine/agent/handlers/WhatsAppHandler';
import type { AgentAction } from '../../engine/agent/contracts/AgentAction';
import type { ExecutionContext } from '../../engine/agent/contracts/ExecutionContext';
import type { ExecutionResult } from '../../engine/agent/contracts/ExecutionResult';

/**
 * WhatsApp user-mediated handoff adapter.
 * Resolves contacts (reporting ambiguity when multiple match) and opens WhatsApp
 * with the prepared message; never claims the message was sent unless verified.
 */
export class WhatsAppIntentAdapter {
  private static handler = new WhatsAppHandler();

  static async execute(action: AgentAction, _context: ExecutionContext): Promise<ExecutionResult> {
    const contact = String(action.parameters.contact || action.target || '');
    const message = String(action.parameters.message || '');
    const candidates = action.parameters.contactCandidates as Array<{ name: string; phone: string }> | undefined;

    if (candidates && candidates.length > 1) {
      return {
        schemaVersion: 1,
        success: false,
        status: 'AWAITING_CONFIRMATION',
        executionMethod: 'USER_MEDIATED_UI',
        evidenceLevel: 'NOT_ATTEMPTED',
        message: `Multiple contacts matched "${contact}": ${candidates.map((c) => c.name).join(', ')}. Please choose one.`,
        verified: false,
        errorCode: 'CONTACT_AMBIGUOUS',
        data: { candidates },
      };
    }

    const mappedAction = action.operation === 'CALL' ? 'call' : message ? 'compose' : 'open';
    const res = await this.handler.handle(mappedAction, { contact, message });
    return {
      schemaVersion: 1,
      success: res.success,
      status: res.success ? 'SUCCESS' : 'FAILED',
      executionMethod: 'USER_MEDIATED_UI',
      evidenceLevel: res.success ? 'HANDED_OFF' : 'ATTEMPTED',
      message: res.message,
      verified: false,
      data: res.openedUrl ? { openedUrl: res.openedUrl } : undefined,
    };
  }
}
