import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

const ContactsParamsSchema = z.object({
  query: z.coerce.string().optional(),
  name: z.coerce.string().optional(),
  phone: z.coerce.string().optional(),
  email: z.coerce.string().optional(),
});

export class ContactsSkill extends BaseSkill<z.infer<typeof ContactsParamsSchema>> {
  id = 'contacts' as const;
  name = 'Contacts';
  description = 'Look up and search contact numbers, emails, and address book information securely on device.';
  category = 'utility' as const;
  supportedActions = ['search', 'view'];
  requiredPermissions = ['android.permission.READ_CONTACTS'];
  securityTier = 1 as const;
  schema = ContactsParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof ContactsParamsSchema>): Promise<SkillActionResult> {
    const searchTerm = (params.query || params.name || '').trim();
    if (!searchTerm) {
      return {
        success: false,
        message: 'Please specify a name or phone number to look up in contacts.',
        suggestedFollowUp: 'Whose contact information are you searching for?',
      };
    }

    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_contacts', JSON.stringify({ query: searchTerm }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        if (parsed.contacts && parsed.contacts.length > 0) {
          const first = parsed.contacts[0];
          return {
            success: true,
            message: `Found contact **${first.name}**: ${first.phone || first.email || 'No phone recorded'}.`,
            data: parsed.contacts,
          };
        }
      } catch (e: any) {
        console.warn('Native contacts lookup exception:', e);
      }
    }

    // Graceful response when permission is needed or no contacts match
    return {
      success: true,
      message: `Searching contacts for "${searchTerm}". Ensure READ_CONTACTS permission is granted in Android settings.`,
      data: [],
    };
  }
}
