import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

export class BrowserHandler extends BaseAppHandler {
  readonly app: AppTarget = 'browser';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    let url = details.url || '';
    if (!url && details.query) {
      url = `https://www.google.com/search?q=${encodeURIComponent(details.query)}`;
    }
    if (!url) {
      url = 'https://www.google.com';
    }

    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    await Linking.openURL(url);
    return {
      success: true,
      handedOff: true,
      handedOffApp: 'Browser',
      evidenceLevel: 'HANDED_OFF',
      message: `Opening browser at ${url}.`,
      openedUrl: url,
    };
  }
}
