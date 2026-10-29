import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { AppCapabilityRegistry } from '../AppCapabilityRegistry';

export class TelegramHandler extends BaseAppHandler {
  readonly app: AppTarget = 'telegram';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const message = details.message || '';
    const encoded = encodeURIComponent(message);
    const nativeUrl = action === 'open' && !message ? 'tg://' : `tg://msg?text=${encoded}`;
    const webFallback = action === 'open' ? 'https://web.telegram.org' : `https://t.me/share/url?url=&text=${encoded}`;

    try {
      await Linking.openURL(nativeUrl);
      return {
        success: true,
        message: details.contact
          ? `Prepared Telegram message for ${details.contact}. Opening Telegram for your review.`
          : 'Opening Telegram.',
        openedUrl: nativeUrl,
      };
    } catch (e1) {
      try {
        await Linking.openURL(webFallback);
        return {
          success: true,
          message: details.contact
            ? `Prepared Telegram message for ${details.contact} via web link.`
            : 'Opened Telegram web link.',
          openedUrl: webFallback,
          fallbackOccurred: true,
        };
      } catch (e2) {
        const playStoreUrl = 'market://details?id=org.telegram.messenger';
        const storeWeb = 'https://play.google.com/store/apps/details?id=org.telegram.messenger';
        try {
          if (await Linking.canOpenURL(playStoreUrl)) {
            await Linking.openURL(playStoreUrl);
          } else {
            await Linking.openURL(storeWeb);
          }
        } catch {}
        return {
          success: false,
          message: "Telegram isn't installed on this device. Opening Google Play Store.",
          fallbackOccurred: true,
        };
      }
    }
  }
}
