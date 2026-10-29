import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { AppCapabilityRegistry } from '../AppCapabilityRegistry';

export class WhatsAppHandler extends BaseAppHandler {
  readonly app: AppTarget = 'whatsapp';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const registry = AppCapabilityRegistry.getInstance();
    const isInstalled = await registry.isAppInstalled('whatsapp');

    if (!isInstalled) {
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

    if (action === 'open') {
      const openUrl = 'whatsapp://';
      await Linking.openURL(openUrl);
      return { success: true, message: 'Opening WhatsApp.', openedUrl: openUrl };
    }

    // Compose / Send message
    const message = details.message || '';
    const phone = details.phone ? details.phone.replace(/[^0-9]/g, '') : '';
    const encoded = encodeURIComponent(message);

    let sendUrl = `whatsapp://send?text=${encoded}`;
    if (phone) {
      sendUrl = `whatsapp://send?phone=${phone}&text=${encoded}`;
    }

    try {
      await Linking.openURL(sendUrl);
      return {
        success: true,
        message: details.contact
          ? `Prepared WhatsApp message for ${details.contact}. Opening WhatsApp for your final review.`
          : 'Prepared WhatsApp message. Opening WhatsApp for review.',
        openedUrl: sendUrl,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Could not open WhatsApp: ${err.message}`,
      };
    }
  }
}
