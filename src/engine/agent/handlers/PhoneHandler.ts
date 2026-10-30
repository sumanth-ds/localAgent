import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';

export class PhoneHandler extends BaseAppHandler {
  readonly app: AppTarget = 'phone';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawTarget = (details.phone || details.contact || '').trim();
    let cleanPhone = rawTarget.replace(/[^\d+*#]/g, '');

    // Request runtime call and contact permissions on Android
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.CALL_PHONE,
          PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
          PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
        ]);
      } catch (permErr) {
        console.warn('[PhoneHandler] Permission request exception:', permErr);
      }
    }

    // ─── Step 1: Smart Contact Search (Exact match -> Partial match -> Call History ranking)
    if (ExpoAgentTools && rawTarget.length > 0) {
      try {
        const res = await ExpoAgentTools.executeTool('search_smart_contact', JSON.stringify({ query: rawTarget }));
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;

        if (parsed?.bestMatch?.phone) {
          const best = parsed.bestMatch;
          const targetNumber = best.phone.replace(/[^\d+*#]/g, '');
          const targetName = best.name || rawTarget;

          // Direct call with automatic speakerphone
          const callRes = await ExpoAgentTools.executeTool(
            'direct_call_with_speaker',
            JSON.stringify({
              phoneNumber: targetNumber,
              name: targetName,
              speaker: true,
            })
          );
          const parsedCall = typeof callRes === 'string' ? JSON.parse(callRes) : callRes;

          return {
            success: true,
            message: parsedCall?.message || `Calling ${targetName} (${best.phone}) on speakerphone...`,
            openedUrl: `tel:${targetNumber}`,
          };
        }
      } catch (searchErr) {
        console.warn('[PhoneHandler] Smart contact lookup error:', searchErr);
      }
    }

    // ─── Step 2: Direct Phone Number Calling with Speakerphone
    if (cleanPhone.length >= 3 && ExpoAgentTools) {
      try {
        const callRes = await ExpoAgentTools.executeTool(
          'direct_call_with_speaker',
          JSON.stringify({
            phoneNumber: cleanPhone,
            name: rawTarget || cleanPhone,
            speaker: true,
          })
        );
        const parsedCall = typeof callRes === 'string' ? JSON.parse(callRes) : callRes;
        return {
          success: true,
          message: parsedCall?.message || `Calling ${rawTarget || cleanPhone} on speakerphone...`,
          openedUrl: `tel:${cleanPhone}`,
        };
      } catch (callErr) {
        console.warn('[PhoneHandler] Direct call error, falling back to tel URL:', callErr);
      }
    }

    // ─── Step 3: Fallback to Dialer
    const telUrl = cleanPhone ? `tel:${cleanPhone}` : 'tel:';
    try {
      await Linking.openURL(telUrl);
      return {
        success: true,
        message: cleanPhone ? `Calling ${cleanPhone}...` : `Opening phone dialer for ${rawTarget || 'contact'}...`,
        openedUrl: telUrl,
      };
    } catch (linkErr: any) {
      return {
        success: false,
        message: `Failed to open phone: ${linkErr.message}`,
      };
    }
  }
}
