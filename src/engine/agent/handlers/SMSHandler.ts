import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';
import { ContactResolutionEngine } from '../../contacts/ContactResolutionEngine';

export class SMSHandler extends BaseAppHandler {
  readonly app: AppTarget = 'sms';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawPhone = (details.phone || '').trim();
    const rawContact = (details.contact || '').trim();
    const rawTarget = rawPhone || rawContact;
    const directNumber = /^[+\d\s().-]+$/.test(rawPhone || rawTarget) && (rawPhone || rawTarget).replace(/\D/g, '').length >= 3;
    let cleanPhone = directNumber ? (rawPhone || rawTarget).replace(/[^\d+*#]/g, '') : '';
    let matchedName = rawContact || rawTarget;
    const message = (details.message || '').trim();

    if (action === 'open' && !rawTarget) {
      try {
        await Linking.openURL('sms:');
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'Messages',
          evidenceLevel: 'HANDED_OFF',
          message: 'Opened Messages app.',
          openedUrl: 'sms:',
        };
      } catch (err: unknown) {
        return {
          success: false,
          evidenceLevel: 'FAILED',
          message: `Could not launch SMS app: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    // 1. Resolve Contact Name to Phone Number via ContactResolutionEngine (never blindly auto-select)
    if (!directNumber && rawTarget.length > 0) {
      const resolution = await ContactResolutionEngine.getInstance().resolveForAction(rawTarget);
      if (resolution.status === 'permission_denied') {
        return {
          success: false,
          permissionRequired: ['android.permission.READ_CONTACTS'],
          errorCode: resolution.errorCode,
          message: resolution.message || 'Allow Contacts access to find that recipient.',
        };
      }
      if (resolution.status === 'ambiguous') {
        return {
          success: false,
          needsSelection: true,
          candidates: resolution.candidates,
          message: resolution.message || `Multiple contacts match “${rawTarget}”. Please select one.`,
        };
      }
      if (resolution.status !== 'resolved' || !resolution.candidate) {
        return {
          success: false,
          errorCode: resolution.errorCode || 'CONTACT_NOT_FOUND',
          message: resolution.message || `I couldn't find “${rawTarget}” in your contacts. No SMS was sent.`,
        };
      }
      cleanPhone = resolution.candidate.phone.replace(/[^\d+*#]/g, '');
      matchedName = resolution.candidate.name;
    }

    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.SEND_SMS,
        ]);
      } catch (e) {
        console.warn('[SMSHandler] Permission request error:', e);
      }
    }

    // 2. Direct SMS Dispatch or Native SMS Composer via ExpoAgentTools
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
          const isDirectSent = Boolean(parsedSms?.directSent);
          return {
            success: true,
            handedOff: !isDirectSent,
            handedOffApp: isDirectSent ? undefined : 'Messages',
            evidenceLevel: isDirectSent ? 'VERIFIED_COMPLETED' : 'HANDED_OFF',
            message: parsedSms?.message || `Sent SMS to ${matchedName} (${cleanPhone}): "${message}"`,
            openedUrl: `sms:${cleanPhone}`,
          };
        }
        if (parsedSms?.code === 'APP_LOCKED' || parsedSms?.status === 'pending_confirmation') {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: parsedSms.message || 'SMS action could not be authorized.',
          };
        }
        console.warn('[SMSHandler] Native SMS tool did not succeed, falling back:', parsedSms?.message);
      } catch (toolErr) {
        console.warn('[SMSHandler] Native SMS tool error, falling back:', toolErr);
      }
    }

    if (cleanPhone.length < 3) {
      return {
        success: false,
        errorCode: 'INVALID_PHONE',
        message: 'No valid phone number was resolved for this SMS.',
      };
    }

    // 3. Fallback to standard URL scheme
    const encoded = encodeURIComponent(message || "Hello! I'll call you later.");
    const smsUrl = `sms:${cleanPhone}?body=${encoded}`;

    try {
      await Linking.openURL(smsUrl);
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Messages',
        evidenceLevel: 'HANDED_OFF',
        message: `Opened Messages to send SMS to ${matchedName} (${cleanPhone}).`,
        openedUrl: smsUrl,
      };
    } catch (err: unknown) {
      return {
        success: false,
        evidenceLevel: 'FAILED',
        message: `Could not launch SMS app: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}
