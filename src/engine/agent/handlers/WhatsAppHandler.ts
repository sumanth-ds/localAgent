import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { Logger } from '../../diagnostics/Logger';
import { ContactResolutionEngine } from '../../contacts/ContactResolutionEngine';

export class WhatsAppHandler extends BaseAppHandler {
  readonly app: AppTarget = 'whatsapp';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawPhone = (details.phone || '').trim();
    const rawContact = (details.contact || '').trim();
    const rawTarget = rawPhone || rawContact;
    const directNumber = /^[+\d\s().-]+$/.test(rawPhone || rawTarget) && (rawPhone || rawTarget).replace(/\D/g, '').length >= 5;
    let cleanPhone = directNumber ? (rawPhone || rawTarget).replace(/[^0-9]/g, '') : '';
    let matchedName = rawContact || rawTarget;
    const message = details.message || '';
    const encoded = encodeURIComponent(message);

    // 1. Resolve contact name to phone number using ContactResolutionEngine (never blindly auto-select)
    if (!directNumber && rawTarget.length > 0 && action !== 'open') {
      const resolution = await ContactResolutionEngine.getInstance().resolveForAction(rawTarget);
      if (resolution.status === 'permission_denied') {
        return {
          success: false,
          permissionRequired: ['android.permission.READ_CONTACTS'],
          errorCode: resolution.errorCode,
          message: resolution.message || 'Allow Contacts access to look up that contact.',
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
          message: resolution.message || `I couldn't find “${rawTarget}” in your contacts.`,
        };
      }
      cleanPhone = resolution.candidate.phone.replace(/[^0-9]/g, '');
      matchedName = resolution.candidate.name;
    }

    // 2. Format international numbers if 10 digits
    const formattedPhone = (cleanPhone.length === 10 && !cleanPhone.startsWith('91'))
      ? `91${cleanPhone}`
      : cleanPhone;

    // 3. Handle WhatsApp Call (opens chat in WhatsApp; direct call cannot be triggered via URL scheme)
    if (action === 'call') {
      const callUrl = formattedPhone ? `whatsapp://send?phone=${formattedPhone}` : 'whatsapp://';
      try {
        await Linking.openURL(callUrl);
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'WhatsApp',
          evidenceLevel: 'HANDED_OFF',
          message: matchedName
            ? `Opened WhatsApp for ${matchedName}. Tap the call button in WhatsApp to place the call.`
            : 'Opened WhatsApp.',
          openedUrl: callUrl,
        };
      } catch (err: unknown) {
        return {
          success: false,
          evidenceLevel: 'FAILED',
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
        handedOff: true,
        handedOffApp: 'WhatsApp',
        evidenceLevel: 'HANDED_OFF',
        message: matchedName
          ? `Prepared WhatsApp message for ${matchedName}. Review and send in WhatsApp.`
          : 'Opened WhatsApp.',
        openedUrl: sendUrl,
      };
    } catch (err) {
      Logger.warn('WhatsAppHandler', 'Native WhatsApp intent failed, trying web link fallback', {
        error: err instanceof Error ? err.message : String(err),
      });
      const universalUrl = formattedPhone
        ? `https://wa.me/${formattedPhone}?text=${encoded}`
        : `https://api.whatsapp.com/send?text=${encoded}`;
      try {
        await Linking.openURL(universalUrl);
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'WhatsApp (Web)',
          evidenceLevel: 'HANDED_OFF',
          message: 'Opened WhatsApp web link.',
          openedUrl: universalUrl,
          fallbackOccurred: true,
        };
      } catch (e2) {
        Logger.warn('WhatsAppHandler', 'Universal WhatsApp web link failed', {
          error: e2 instanceof Error ? e2.message : String(e2),
        });
        return {
          success: false,
          evidenceLevel: 'FAILED',
          message: "WhatsApp isn't installed or could not be opened.",
        };
      }
    }
  }
}
