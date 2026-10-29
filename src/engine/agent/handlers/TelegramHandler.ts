import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { AppCapabilityRegistry } from '../AppCapabilityRegistry';

export class TelegramHandler extends BaseAppHandler {
  readonly app: AppTarget = 'telegram';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const registry = AppCapabilityRegistry.getInstance();
    const isInstalled = await registry.isAppInstalled('telegram');

    if (!isInstalled) {
      const playStoreUrl = 'market://details?id=org.telegram.messenger';
      const webFallback = 'https://play.google.com/store/apps/details?id=org.telegram.messenger';
      try {
        if (await Linking.canOpenURL(playStoreUrl)) {
          await Linking.openURL(playStoreUrl);
        } else {
          await Linking.openURL(webFallback);
        }
      } catch {}
      return {
        success: false,
        message: "Telegram isn't installed on this device. Opening Google Play Store.",
        fallbackOccurred: true,
      };
    }

    if (action === 'open') {
      const openUrl = 'tg://';
      try {
        if (await Linking.canOpenURL(openUrl)) {
          await Linking.openURL(openUrl);
          return { success: true, message: 'Opening Telegram.', openedUrl: openUrl };
        }
      } catch {}
      const web = 'https://web.telegram.org';
      await Linking.openURL(web);
      return { success: true, message: 'Opening Telegram.', openedUrl: web, fallbackOccurred: true };
    }

    // Send / Compose
    const message = details.message || '';
    const encoded = encodeURIComponent(message);
    const nativeUrl = `tg://msg?text=${encoded}`;
    const webFallback = `https://t.me/share/url?url=&text=${encoded}`;

    try {
      if (await Linking.canOpenURL(nativeUrl)) {
        await Linking.openURL(nativeUrl);
        return {
          success: true,
          message: details.contact
            ? `Prepared Telegram message for ${details.contact}. Opening Telegram for your review.`
            : 'Prepared Telegram message. Opening Telegram for review.',
          openedUrl: nativeUrl,
        };
      }
    } catch {}

    await Linking.openURL(webFallback);
    return {
      success: true,
      message: `Opened Telegram web share link.`,
      openedUrl: webFallback,
      fallbackOccurred: true,
    };
  }
}
