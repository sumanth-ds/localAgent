import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { Logger } from '../../diagnostics/Logger';
import { ContactResolutionEngine } from '../../contacts/ContactResolutionEngine';

export class TelegramHandler extends BaseAppHandler {
  readonly app: AppTarget = 'telegram';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    let contactName = (details.contact || '').trim();
    if (contactName && action !== 'open' && !details.phone) {
      const resolution = await ContactResolutionEngine.getInstance().resolveForAction(contactName);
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
          message: resolution.message || `Multiple contacts match “${contactName}”. Please select one.`,
        };
      }
      if (resolution.status === 'resolved' && resolution.candidate) {
        contactName = resolution.candidate.name;
      }
    }

    const message = details.message || '';
    const encoded = encodeURIComponent(message);
    const nativeUrl = action === 'open' && !message ? 'tg://' : `tg://msg?text=${encoded}`;
    const webFallback = action === 'open' ? 'https://web.telegram.org' : `https://t.me/share/url?url=&text=${encoded}`;

    try {
      await Linking.openURL(nativeUrl);
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Telegram',
        evidenceLevel: 'HANDED_OFF',
        message: contactName
          ? `Prepared Telegram message for ${contactName}. Choose the chat in Telegram to send.`
          : 'Opening Telegram.',
        openedUrl: nativeUrl,
      };
    } catch (e1) {
      Logger.warn('TelegramHandler', 'Native Telegram URL failed, trying web fallback', {
        error: e1 instanceof Error ? e1.message : String(e1),
      });
      try {
        await Linking.openURL(webFallback);
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'Telegram (Web)',
          evidenceLevel: 'HANDED_OFF',
          message: contactName
            ? `Prepared Telegram message for ${contactName} via web link.`
            : 'Opened Telegram web link.',
          openedUrl: webFallback,
          fallbackOccurred: true,
        };
      } catch (e2) {
        Logger.warn('TelegramHandler', 'Web Telegram URL failed, redirecting to Play Store', {
          error: e2 instanceof Error ? e2.message : String(e2),
        });
        const playStoreUrl = 'market://details?id=org.telegram.messenger';
        const storeWeb = 'https://play.google.com/store/apps/details?id=org.telegram.messenger';
        try {
          if (await Linking.canOpenURL(playStoreUrl)) {
            await Linking.openURL(playStoreUrl);
          } else {
            await Linking.openURL(storeWeb);
          }
        } catch (e3) {
          Logger.warn('TelegramHandler', 'Play Store navigation failed', {
            error: e3 instanceof Error ? e3.message : String(e3),
          });
        }
        return {
          success: false,
          evidenceLevel: 'FAILED',
          message: "Telegram isn't installed on this device. Opening Google Play Store.",
          fallbackOccurred: true,
        };
      }
    }
  }
}
