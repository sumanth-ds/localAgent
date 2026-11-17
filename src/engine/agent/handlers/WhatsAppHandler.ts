import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';
import { Logger } from '../../diagnostics/Logger';

export class WhatsAppHandler extends BaseAppHandler {
  readonly app: AppTarget = 'whatsapp';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawTarget = (details.contact || details.phone || '').trim();
    let cleanPhone = rawTarget.replace(/[^0-9]/g, '');
    let matchedName = rawTarget;
    const message = details.message || '';
    const encoded = encodeURIComponent(message);

    // 1. Resolve contact name to phone number using smart contact search
    if (ExpoAgentTools && rawTarget.length > 0) {
      try {
        if (Platform.OS === 'android') {
          await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
          ]);
        }

        const res = await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query: rawTarget }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        if (parsed?.bestMatch?.phone) {
          cleanPhone = parsed.bestMatch.phone.replace(/[^0-9]/g, '');
          matchedName = parsed.bestMatch.name || rawTarget;
        }
      } catch (e) {
        console.warn('[WhatsAppHandler] Contact resolution error:', e);
      }
    }

    // 2. Format international numbers if 10 digits (e.g. assume local carrier code if needed or pass as-is)
    // If cleanPhone is 10 digits and in India, prepend 91 for WhatsApp web API compatibility
    const formattedPhone = (cleanPhone.length === 10 && !cleanPhone.startsWith('91'))
      ? `91${cleanPhone}`
      : cleanPhone;

    // 3. Handle WhatsApp Call
    if (action === 'call') {
      const callUrl = formattedPhone ? `whatsapp://send?phone=${formattedPhone}` : 'whatsapp://';
      try {
        await Linking.openURL(callUrl);
        return {
          success: true,
          message: matchedName
            ? `Opening WhatsApp to call ${matchedName} (${cleanPhone || 'contact'})...`
            : 'Opening WhatsApp...',
          openedUrl: callUrl,
        };
      } catch (err: unknown) {
        return {
          success: false,
          message: `Could not launch WhatsApp: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    // 4. Handle WhatsApp Message
    const sendUrl = action === 'open' && !message
      ? 'whatsapp://'
      : (formattedPhone ? `whatsapp://send?phone=${formattedPhone}&text=${encoded}` : `whatsapp://send?text=${encoded}`);

    try {
      await Linking.openURL(sendUrl);
      return {
        success: true,
        message: matchedName
          ? `Prepared WhatsApp message for ${matchedName}. Opening WhatsApp.`
          : 'Opening WhatsApp.',
        openedUrl: sendUrl,
      };
    } catch (err) {
      Logger.warn('WhatsAppHandler', 'Native WhatsApp intent failed, trying web link fallback', {
        error: err instanceof Error ? err.message : String(err),
      });
      // Universal fallback wa.me
      const universalUrl = formattedPhone
        ? `https://wa.me/${formattedPhone}?text=${encoded}`
        : `https://api.whatsapp.com/send?text=${encoded}`;
      try {
        await Linking.openURL(universalUrl);
        return {
          success: true,
          message: 'Opening WhatsApp link.',
          openedUrl: universalUrl,
        };
      } catch (e2) {
        Logger.warn('WhatsAppHandler', 'Universal WhatsApp web link failed', {
          error: e2 instanceof Error ? e2.message : String(e2),
        });
        return {
          success: false,
          message: "WhatsApp isn't installed or could not be opened.",
        };
      }
    }
  }
}
