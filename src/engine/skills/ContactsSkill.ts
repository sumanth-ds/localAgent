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
        const hasPermission = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
        if (!hasPermission) {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
            {
              title: 'Contacts Access Required',
              message: 'Allow your private assistant to look up contacts securely on your phone.',
              buttonPositive: 'Allow',
              buttonNegative: 'Don\'t Allow',
            }
          );
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            return {
              success: false,
              message: 'Contacts permission was denied. Please allow contacts access in Settings to view contact details.',
            };
          }
        }
      } catch (permErr: any) {
        console.warn('Contacts permission check exception:', permErr);
      }
    }

    if (ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_contacts', JSON.stringify({ query: searchTerm }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        if (parsed.contacts && parsed.contacts.length > 0) {
          const lines = parsed.contacts.map((c: any) => `• **${c.name}**: ${c.phone || 'No phone'}`).join('\n');
          return {
            success: true,
            message: searchTerm
              ? `Found ${parsed.contacts.length} contact(s) matching "${searchTerm}":\n${lines}`
              : `Here are your contacts on device:\n${lines}`,
            data: parsed.contacts,
          };
        } else {
          return {
            success: true,
            message: searchTerm
              ? `No contacts found matching "${searchTerm}" in your phone address book.`
              : 'No contacts found on this device.',
            data: [],
          };
        }
      } catch (e: any) {
        console.warn('Native contacts lookup exception:', e);
      }
    }

    return {
      success: true,
      message: `No contacts matching "${searchTerm}" could be retrieved.`,
      data: [],
    };
  }
}
