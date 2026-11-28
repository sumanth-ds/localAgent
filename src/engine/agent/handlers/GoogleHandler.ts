import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

export class GoogleHandler extends BaseAppHandler {
  readonly app: AppTarget = 'google';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const query = details.query || '';

    if (!query || action === 'open') {
      const url = 'https://www.google.com';
      await Linking.openURL(url);
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Google',
        evidenceLevel: 'HANDED_OFF',
        message: 'Opening Google.',
        openedUrl: url,
      };
    }

    const encoded = encodeURIComponent(query);
    const searchUrl = `https://www.google.com/search?q=${encoded}`;
    await Linking.openURL(searchUrl);

    return {
      success: true,
      handedOff: true,
      handedOffApp: 'Google Search',
      evidenceLevel: 'HANDED_OFF',
      message: `Opened Google search for "${query}".`,
      openedUrl: searchUrl,
    };
  }
}
