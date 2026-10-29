import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';

export class PhoneHandler extends BaseAppHandler {
  readonly app: AppTarget = 'phone';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawTarget = (details.phone || details.contact || '').trim();
    let cleanPhone = rawTarget.replace(/[^\d+*#]/g, '');
    let matchedName = rawTarget;

    // If target has letters or fewer than 3 digits, lookup in local device contacts
    if (cleanPhone.length < 3 && rawTarget.length > 0 && ExpoAgentTools) {
      try {
        const res = await ExpoAgentTools.executeTool('search_contacts', JSON.stringify({ query: rawTarget }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        if (parsed.contacts && parsed.contacts.length > 0) {
          const match = parsed.contacts[0];
          if (match.phone) {
            cleanPhone = match.phone.replace(/[^\d+*#]/g, '');
            matchedName = match.name || rawTarget;
          }
        }
      } catch (e) {
        console.warn('[PhoneHandler] Contact lookup exception:', e);
      }
    }

    if (!cleanPhone) {
      const dialerUrl = 'tel:';
      await Linking.openURL(dialerUrl);
      return { success: true, message: `Opening Phone dialer for ${rawTarget || 'contact'}.`, openedUrl: dialerUrl };
    }

    const telUrl = `tel:${cleanPhone}`;
    await Linking.openURL(telUrl);
    return {
      success: true,
      message: `Calling ${matchedName} (${cleanPhone})...`,
      openedUrl: telUrl,
    };
  }
}
