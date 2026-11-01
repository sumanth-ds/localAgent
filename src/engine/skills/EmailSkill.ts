import { z } from 'zod';
import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

const EmailParamsSchema = z.object({
  to: z.string().trim().min(1, 'Enter a recipient email address.').max(320),
  subject: z.string().trim().max(200).default(''),
  body: z.string().trim().max(10000).default(''),
});

export class EmailSkill extends BaseSkill<z.infer<typeof EmailParamsSchema>> {
  id = 'email' as const;
  name = 'Email Draft';
  description = 'Opens a pre-filled email draft in the user-selected email app; it never sends email.';
  category = 'communication' as const;
  supportedActions = ['compose'];
  requiredPermissions: string[] = [];
  securityTier = 3 as const;
  schema = EmailParamsSchema;

  protected async handleAction(
    action: string,
    params: z.infer<typeof EmailParamsSchema>,
  ): Promise<SkillActionResult> {
    if (action !== 'compose') {
      return { success: false, message: 'Email supports composing drafts only.', error: 'UNSUPPORTED_ACTION' };
    }
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(params.to)) {
      return { success: false, message: 'Enter one valid recipient email address.', error: 'INVALID_RECIPIENT' };
    }
    if (!ExpoAgentTools) {
      return { success: false, message: 'Email draft opening is available only in the installed Android app.', error: 'UNSUPPORTED_PLATFORM' };
    }

    try {
      const rawResult = await ExpoAgentTools.executeTool('compose_email', JSON.stringify(params));
      const result = JSON.parse(rawResult) as { status?: string; message?: string };
      if (result.status !== 'success') {
        return {
          success: false,
          message: result.message || 'Could not open an email draft.',
          error: result.status || 'EMAIL_COMPOSE_FAILED',
        };
      }
      return {
        success: true,
        message: result.message || 'Email draft opened. Review it in your email app; nothing was sent.',
        data: { recipient: params.to, subject: params.subject },
      };
    } catch (error) {
      console.warn('[EmailSkill] Could not open email draft:', error);
      return {
        success: false,
        message: 'Could not open an email draft. Check that an email app is installed.',
        error: 'EMAIL_COMPOSE_FAILED',
      };
    }
  }
}
