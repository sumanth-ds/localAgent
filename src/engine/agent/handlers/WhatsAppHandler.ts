import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { AppCapabilityRegistry } from '../AppCapabilityRegistry';

export class WhatsAppHandler extends BaseAppHandler {
  readonly app: AppTarget = 'whatsapp';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    // Compose / Send message URL
    const message = details.message || '';
    const phone = details.phone ? details.phone.replace(/[^0-9]/g, '') : '';
    const encoded = encodeURIComponent(message);

    let sendUrl = action === 'open' && !message
      ? 'whatsapp://'
      : (phone ? `whatsapp://send?phone=${phone}&text=${encoded}` : `whatsapp://send?text=${encoded}`);

    try {
      await Linking.openURL(sendUrl);
      return {
        success: true,
        message: details.contact
          ? `Prepared WhatsApp message for ${details.contact}. Opening WhatsApp for your review.`
          : 'Opening WhatsApp.',
        openedUrl: sendUrl,
      };
    } catch (err: any) {
      // If direct scheme fails, try browser/universal fallback wa.me
      const universalUrl = phone
        ? `https://wa.me/${phone}?text=${encoded}`
        : `https://api.whatsapp.com/send?text=${encoded}`;
      try {
        await Linking.openURL(universalUrl);
        return {
          success: true,
          message: 'Opening WhatsApp Web link.',
          openedUrl: universalUrl,
        };
      } catch (e2) {
        // App is genuinely not installed and web failed, redirect to Play Store
        const playStoreUrl = 'market://details?id=com.whatsapp';
        const webFallback = 'https://play.google.com/store/apps/details?id=com.whatsapp';
        try {
          if (await Linking.canOpenURL(playStoreUrl)) {
            await Linking.openURL(playStoreUrl);
          } else {
            await Linking.openURL(webFallback);
          }
        } catch {}
        return {
          success: false,
          message: "WhatsApp isn't installed on this device. Opening Google Play Store.",
          fallbackOccurred: true,
        };
      }
    }
  }
}
