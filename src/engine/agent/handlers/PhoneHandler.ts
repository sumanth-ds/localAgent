import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

export class PhoneHandler extends BaseAppHandler {
  readonly app: AppTarget = 'phone';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const rawPhone = details.phone || details.contact || '';
    const cleanPhone = rawPhone.replace(/[^\d+*#]/g, '');

    if (!cleanPhone) {
      const dialerUrl = 'tel:';
      await Linking.openURL(dialerUrl);
      return { success: true, message: 'Opening Phone dialer.', openedUrl: dialerUrl };
    }

    const telUrl = `tel:${cleanPhone}`;
    await Linking.openURL(telUrl);
    return {
      success: true,
      message: `Placing call to ${details.contact || cleanPhone}.`,
      openedUrl: telUrl,
    };
  }
}
