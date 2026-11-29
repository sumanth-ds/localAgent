import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import ExpoAgentTools from '../../../../modules/expo-agent-tools/src';
import { ContactResolutionEngine } from '../../contacts/ContactResolutionEngine';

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

      const directNumber = /^[+\d\s().-]+$/.test(rawTarget) && rawTarget.replace(/\D/g, '').length >= 5;
      let selectedCandidate: {
        contactId?: number;
        lookupKey?: string;
        phone: string;
        name: string;
      } | undefined = details.phone && details.contact ? {
        phone: details.phone,
        name: details.contact,
      } : undefined;

      if (!selectedCandidate && !directNumber) {
        const resolution = await ContactResolutionEngine.getInstance().resolveForAction(rawTarget, { requirePhone: false });
        if (resolution.status === 'permission_denied') {
          return {
            success: false,
            permissionRequired: ['android.permission.READ_CONTACTS'],
            errorCode: resolution.errorCode,
            message: resolution.message || 'Allow Contacts access to view contacts.',
          };
        }
        if (resolution.status === 'ambiguous') {
          return {
            success: false,
            needsSelection: true,
            candidates: resolution.candidates,
            message: resolution.message || `Multiple contacts match "${rawTarget}". Select one below.`,
          };
        }
        if (resolution.status !== 'resolved' || !resolution.candidate) {
          return {
            success: false,
            errorCode: resolution.errorCode,
            message: resolution.message || `I couldn’t find “${rawTarget}” in your contacts.`,
          };
        }
        selectedCandidate = resolution.candidate;
      }

      if (!ExpoAgentTools) {
        return { success: false, message: 'Contact service is unavailable on this device.' };
      }

      try {
        const best: { contactId?: number; lookupKey?: string; phone: string; name: string } =
          selectedCandidate || { phone: rawTarget, name: rawTarget };
        const res = parseResult(await ExpoAgentTools.executeTool('open_contact', JSON.stringify({
          contactId: best.contactId,
          lookupKey: best.lookupKey,
          phone: best.phone,
          name: best.name,
        })));
        if (res?.status === 'error') {
          return { success: false, message: String(res.message || 'Could not open contact.'), data: res };
        }
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'Contacts',
          evidenceLevel: 'HANDED_OFF',
          message: `Opened ${best.name || rawTarget} in Contacts.`,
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

    const rawPhone = (details.phone || '').trim();
    const rawContact = (details.contact || '').trim();
    const rawTarget = rawPhone || rawContact;
    if (!rawTarget) return { success: false, message: 'Who would you like to call?' };

    const directNumber = /^[+\d\s().-]+$/.test(rawPhone || rawTarget) && (rawPhone || rawTarget).replace(/\D/g, '').length >= 5;
    let targetName = rawContact || rawTarget;
    let phoneNumber = directNumber ? normalizeNumber(rawPhone || rawTarget) : '';

    if (!directNumber) {
      const resolution = await ContactResolutionEngine.getInstance().resolveForAction(rawTarget, {
        phoneTypeHint: details.phoneTypeHint,
      });
      if (resolution.status === 'permission_denied') {
        return {
          success: false,
          permissionRequired: ['android.permission.READ_CONTACTS'],
          errorCode: resolution.errorCode,
          message: resolution.message || 'Allow Contacts access to look up that person. No call was started.',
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
          errorCode: resolution.errorCode,
          message: resolution.message || `I couldn’t find “${rawTarget}” in your contacts. No call was started.`,
        };
      }
      targetName = resolution.candidate.name;
      phoneNumber = normalizeNumber(resolution.candidate.phone);
      if (!phoneNumber) {
        return { success: false, message: `No phone number is saved for ${targetName}. No call was started.` };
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
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Phone',
            evidenceLevel: 'HANDED_OFF',
            message: `Call request handed off to Phone for ${targetName}.`,
            openedUrl: `tel:${phoneNumber}`,
            data: callResult,
          };
        }
        if (callResult?.status === 'CALL_UI_OPENED' || callResult?.status === 'success') {
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Phone Dialer',
            evidenceLevel: 'HANDED_OFF',
            message: `Phone dialer opened for ${targetName}. Review the number and place the call.`,
            openedUrl: `tel:${phoneNumber}`,
            data: callResult,
          };
        }
        console.warn('[PhoneHandler] Direct call was not started:', callResult?.message);
      } catch (error) {
        console.warn('[PhoneHandler] Direct call failed; opening dialer:', error);
      }
    }

    const dialUrl = `tel:${phoneNumber}`;
    try {
      await Linking.openURL(dialUrl);
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Phone Dialer',
        evidenceLevel: 'HANDED_OFF',
        message: `Phone dialer opened for ${targetName}. Review the number and place the call.`,
        openedUrl: dialUrl,
      };
    } catch (error: unknown) {
      return { success: false, evidenceLevel: 'FAILED', message: `Couldn’t open the phone dialer: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
}
