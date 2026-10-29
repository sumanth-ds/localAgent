import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

export class SMSHandler extends BaseAppHandler {
  readonly app: AppTarget = 'sms';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawPhone = details.phone || details.contact || '';
    const cleanPhone = rawPhone.replace(/[^\d+*#]/g, '');
    const message = details.message || '';
    const encoded = encodeURIComponent(message);

    const smsUrl = cleanPhone
      ? `sms:${cleanPhone}?body=${encoded}`
      : `sms:?body=${encoded}`;

    try {
      await Linking.openURL(smsUrl);
      return {
        success: true,
        message: details.contact
          ? `Prepared SMS for ${details.contact}. Opening Messages.`
          : 'Prepared SMS. Opening Messages app.',
        openedUrl: smsUrl,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Could not launch SMS app: ${err.message}`,
      };
    }
  }
}
