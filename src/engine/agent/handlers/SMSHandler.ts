import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';

export class SMSHandler extends BaseAppHandler {
  readonly app: AppTarget = 'sms';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawTarget = (details.contact || details.phone || '').trim();
    let cleanPhone = rawTarget.replace(/[^\d+*#]/g, '');
    let matchedName = rawTarget;
    const message = (details.message || '').trim();

    // 1. Request SMS and Contact permissions on Android
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.SEND_SMS,
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
        ]);
      } catch (e) {
        console.warn('[SMSHandler] Permission request error:', e);
      }
    }

    // 2. Resolve Contact Name to Phone Number via Smart Contact Search
    if (ExpoAgentTools && rawTarget.length > 0) {
      try {
        const res = await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query: rawTarget }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;

        if (parsed?.bestMatch?.phone) {
          cleanPhone = parsed.bestMatch.phone.replace(/[^\d+*#]/g, '');
          matchedName = parsed.bestMatch.name || rawTarget;
        }
      } catch (searchErr) {
        console.warn('[SMSHandler] Smart contact lookup error:', searchErr);
      }
    }

    // 3. Direct SMS Dispatch or Native SMS Composer via ExpoAgentTools
    if (ExpoAgentTools && cleanPhone.length >= 3) {
      try {
        const smsRes = await ExpoAgentTools.executeTool(
          'send_sms_direct',
          JSON.stringify({
            phoneNumber: cleanPhone,
            message: message || "Hello! I'll call you later.",
            name: matchedName,
            confirmed: true,
          })
        );
        const parsedSms = typeof smsRes === 'string' ? JSON.parse(smsRes) : smsRes;
        if (parsedSms?.status === 'success') {
          return {
            success: true,
            message: parsedSms?.message || `Sent SMS to ${matchedName} (${cleanPhone}): "${message}"`,
            openedUrl: `sms:${cleanPhone}`,
          };
        }
        if (parsedSms?.code === 'APP_LOCKED' || parsedSms?.status === 'pending_confirmation') {
          return {
            success: false,
            message: parsedSms.message || 'SMS action could not be authorized.',
          };
        }
        console.warn('[SMSHandler] Native SMS tool did not succeed, falling back:', parsedSms?.message);
      } catch (toolErr) {
        console.warn('[SMSHandler] Native SMS tool error, falling back:', toolErr);
      }
    }

    // 4. Fallback to standard URL scheme
    const encoded = encodeURIComponent(message || "Hello! I'll call you later.");
    const smsUrl = cleanPhone
      ? `sms:${cleanPhone}?body=${encoded}`
      : `sms:?body=${encoded}`;

    try {
      await Linking.openURL(smsUrl);
      return {
        success: true,
        message: matchedName
          ? `Opening Messages to send SMS to ${matchedName} (${cleanPhone || 'contact'}).`
          : 'Opening Messages app.',
        openedUrl: smsUrl,
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: `Could not launch SMS app: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}
