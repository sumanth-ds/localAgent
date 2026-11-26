import { Linking } from 'react-native';
import type { AgentAction } from '../../engine/agent/contracts/AgentAction';
import type { ExecutionContext } from '../../engine/agent/contracts/ExecutionContext';
import type { ExecutionResult } from '../../engine/agent/contracts/ExecutionResult';

export interface GmailComposeParams {
  to?: string;
  subject?: string;
  body?: string;
}

/**
 * V1 Gmail Integration Adapter using Android ACTION_SENDTO / mailto: user-mediated handoff.
 * Never claims the email was sent; user reviews and sends in the email client.
 */
export class GmailIntentAdapter {
  static async execute(action: AgentAction, _context: ExecutionContext): Promise<ExecutionResult> {
    const params = action.parameters as GmailComposeParams;
    const to = (params.to || action.target || '').trim();
    const subject = (params.subject || '').trim();
    const body = (params.body || '').trim();

    if (action.operation === 'SEND_EMAIL') {
      return {
        schemaVersion: 1,
        success: false,
        status: 'CAPABILITY_DENIED',
        executionMethod: 'USER_MEDIATED_UI',
        evidenceLevel: 'NOT_ATTEMPTED',
        message: 'Direct Gmail API sending is deferred in V1; please review and send from your email composer.',
        verified: false,
        errorCode: 'OAUTH_DEFERRED_V1',
      };
    }

    const queryParts: string[] = [];
    if (subject) queryParts.push(`subject=${encodeURIComponent(subject)}`);
    if (body) queryParts.push(`body=${encodeURIComponent(body)}`);
    const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    const mailtoUrl = `mailto:${encodeURIComponent(to)}${query}`;

    try {
      await Linking.openURL(mailtoUrl);
      return {
        schemaVersion: 1,
        success: true,
        status: 'SUCCESS',
        executionMethod: 'USER_MEDIATED_UI',
        evidenceLevel: 'HANDED_OFF',
        message: to
          ? `Prepared email draft to ${to}. Review and tap Send in your email app.`
          : 'Opened email composer. Review and tap Send in your email app.',
        verified: false,
        data: { mailtoUrl },
      };
    } catch (err) {
      return {
        schemaVersion: 1,
        success: false,
        status: 'FAILED',
        executionMethod: 'USER_MEDIATED_UI',
        evidenceLevel: 'ATTEMPTED',
        message: `Could not open email composer: ${err instanceof Error ? err.message : String(err)}`,
        verified: false,
      };
    }
  }
}
