import { Platform, PermissionsAndroid } from 'react-native';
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
    let searchTerm = (params.query || params.name || '').trim();
    // Normalize generic trigger words
    if (searchTerm.toLowerCase() === 'contacts' || searchTerm.toLowerCase() === 'contact' || searchTerm.toLowerCase() === 'all') {
      searchTerm = '';
    }

    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
          PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
        ]);
      } catch (permErr: unknown) {
        console.warn('Contacts permission check exception:', permErr);
      }
    }

    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query: searchTerm }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;

        if (parsed.contacts && parsed.contacts.length > 0) {
          const count = parsed.contacts.length;
          let summary = '';

          if (parsed.bestMatch && count > 1) {
            summary += `🎯 **Top Match:** ${parsed.bestMatch.name} (${parsed.bestMatch.phone})\n\n`;
          }

          const lines = parsed.contacts.slice(0, 15).map((c: { name?: string; phone?: string; matchType?: string }) => {
            const matchTag = c.matchType === 'exact' ? ' [Exact]' : '';
            return `• **${c.name}**: ${c.phone || 'No phone'}${matchTag}`;
          }).join('\n');

          return {
            success: true,
            message: searchTerm
              ? `${summary}Found ${count} contact(s) matching "${searchTerm}":\n${lines}`
              : `${summary}Here are your contacts on device:\n${lines}`,
            data: parsed.contacts,
          };
        } else {
          return {
            success: true,
            message: searchTerm
              ? `No contacts found matching "${searchTerm}". Check the name or ensure contacts are saved on device.`
              : 'No contacts found on this device.',
            data: [],
          };
        }
      } catch (e: unknown) {
        console.warn('Native contacts lookup error:', e);
      }
    }

    return {
      success: true,
      message: `No contacts found matching "${searchTerm}".`,
      data: [],
    };
  }
}
