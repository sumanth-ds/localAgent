import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

export class YouTubeHandler extends BaseAppHandler {
  readonly app: AppTarget = 'youtube';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const query = details.query || details.songOrArtist || '';

    switch (action) {
      case 'open': {
        const nativeUrl = 'vnd.youtube://';
        const webUrl = 'https://www.youtube.com';
        try {
          if (await Linking.canOpenURL(nativeUrl)) {
            await Linking.openURL(nativeUrl);
            return { success: true, message: 'Opening YouTube.', openedUrl: nativeUrl };
          }
        } catch {}
        await Linking.openURL(webUrl);
        return { success: true, message: 'Opening YouTube.', openedUrl: webUrl, fallbackOccurred: true };
      }

      case 'search':
      case 'play':
      case 'search_and_play': {
        const encoded = encodeURIComponent(query);
        const nativeUrl = `vnd.youtube://results?search_query=${encoded}`;
        const webUrl = `https://www.youtube.com/results?search_query=${encoded}`;

        try {
          if (await Linking.canOpenURL(nativeUrl)) {
            await Linking.openURL(nativeUrl);
            return {
              success: true,
              message: `Searching YouTube for "${query}".`,
              openedUrl: nativeUrl,
            };
          }
        } catch {}

        await Linking.openURL(webUrl);
        return {
          success: true,
          message: `Opening YouTube search for "${query}".`,
          openedUrl: webUrl,
          fallbackOccurred: true,
        };
      }

      default: {
        return this.handle('open', details);
      }
    }
  }
}
