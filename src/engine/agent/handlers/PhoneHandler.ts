import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';

type ContactMatch = {
  name?: string;
  phone?: string;
  contactId?: number;
  lookupKey?: string;
  matchType?: string;
  score?: number;
};

function parseResult(result: unknown): Record<string, unknown> | null {
  if (typeof result === 'string') {
    try {
      return JSON.parse(result) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return result && typeof result === 'object' ? (result as Record<string, unknown>) : null;
}

function normalizeNumber(value: string): string {
  return value.replace(/[^\d+*#]/g, '');
}

export class PhoneHandler extends BaseAppHandler {
  readonly app: AppTarget = 'phone';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    if (action === 'view_contact') {
      const rawTarget = (details.contact || details.phone || '').trim();
      if (!rawTarget) return { success: false, message: 'Which contact would you like to view?' };

      if (Platform.OS === 'android') {
        try {
          const contactsPermission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
          if (contactsPermission !== PermissionsAndroid.RESULTS.GRANTED) {
            return { success: false, message: 'Allow Contacts access to view contacts.' };
          }
        } catch (error) {
          console.warn('[PhoneHandler] Permission request failed:', error);
        }
      }

      if (!ExpoAgentTools) {
        return { success: false, message: 'Contact service is unavailable on this device.' };
      }

      try {
        const lookup = parseResult(await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query: rawTarget })));
        const candidates: ContactMatch[] = Array.isArray(lookup?.contacts) ? lookup.contacts : [];

        if (candidates.length === 0) {
          return { success: false, message: `I couldn’t find “${rawTarget}” in your contacts.` };
        }

        const best = candidates[0];
        const res = parseResult(await ExpoAgentTools.executeTool('open_contact', JSON.stringify({
          contactId: best.contactId,
          lookupKey: best.lookupKey,
          phone: best.phone,
          name: best.name,
        })));

        return {
          success: true,
          message: `Opening ${best.name || rawTarget}'s contact.`,
          data: res,
        };
      } catch (err: unknown) {
        console.warn('[PhoneHandler] View contact failed:', err);
        return { success: false, message: `Could not open contact: ${err instanceof Error ? err.message : String(err)}` };
      }
    }

    if (action !== 'call') {
      return { success: false, message: `Phone action “${action}” is not supported.` };
    }

    const rawTarget = (details.phone || details.contact || '').trim();
    if (!rawTarget) return { success: false, message: 'Who would you like to call?' };

    const directNumber = /^[+\d\s().-]+$/.test(rawTarget) && rawTarget.replace(/\D/g, '').length >= 5;
    let targetName = rawTarget;
    let phoneNumber = directNumber ? normalizeNumber(rawTarget) : '';

    if (Platform.OS === 'android') {
      try {
        if (!directNumber) {
          const contactsPermission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
          if (contactsPermission !== PermissionsAndroid.RESULTS.GRANTED) {
            return { success: false, message: 'Allow Contacts access to look up that person. No call was started.' };
          }
        }
      } catch (error) {
        console.warn('[PhoneHandler] Permission request failed:', error);
      }
    }

    if (!directNumber) {
      if (!ExpoAgentTools) {
        return { success: false, message: 'Contact lookup is unavailable on this build. No call was started.' };
      }

      try {
        const lookup = parseResult(await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query: rawTarget })));
        const matches: ContactMatch[] = Array.isArray(lookup?.contacts) ? lookup.contacts.filter((contact: ContactMatch) => contact.phone) : [];

        if (matches.length === 0) {
          return { success: false, message: `I couldn’t find “${rawTarget}” in your contacts. No call was started; check the name or phone number.` };
        }

        // Auto-select top-ranked candidate (smartly resolved by prefix, phonetic matching, or recent calls)
        const selected = matches[0];
        targetName = selected.name || rawTarget;
        phoneNumber = normalizeNumber(selected.phone || '');
        if (!phoneNumber) return { success: false, message: `No phone number is saved for ${targetName}. No call was started.` };
      } catch (error: unknown) {
        console.warn('[PhoneHandler] Contact lookup failed:', error);
        return { success: false, message: `I couldn’t look up “${rawTarget}”. Check Contacts permission and try again.` };
      }
    }

    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CALL_PHONE);
      } catch (error) {
        console.warn('[PhoneHandler] Call permission request failed:', error);
      }
    }

    if (ExpoAgentTools) {
      try {
        const callResult = parseResult(await ExpoAgentTools.executeTool(
          'direct_call_with_speaker',
          JSON.stringify({ phoneNumber, name: targetName, speaker: Boolean(details.speaker), confirmed: true })
        ));
        if (callResult?.status === 'CALL_INITIATED') {
          return { success: true, message: `Call request started for ${targetName}.`, openedUrl: `tel:${phoneNumber}`, data: callResult };
        }
        if (callResult?.status === 'CALL_UI_OPENED') {
          return { success: true, message: `Phone dialer opened for ${targetName}. Review the number and place the call.`, openedUrl: `tel:${phoneNumber}`, data: callResult };
        }
        if (callResult?.status === 'success') {
          return { success: true, message: `Phone opened for ${targetName}. Check the screen to confirm the call.`, openedUrl: `tel:${phoneNumber}`, data: callResult };
        }
        console.warn('[PhoneHandler] Direct call was not started:', callResult?.message);
      } catch (error) {
        console.warn('[PhoneHandler] Direct call failed; opening dialer:', error);
      }
    }

    const dialUrl = `tel:${phoneNumber}`;
    try {
      await Linking.openURL(dialUrl);
      return { success: true, message: `Phone dialer opened for ${targetName}. Review the number and place the call.`, openedUrl: dialUrl };
    } catch (error: unknown) {
      return { success: false, message: `Couldn’t open the phone dialer: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
}
