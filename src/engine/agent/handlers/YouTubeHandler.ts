import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { Logger } from '../../diagnostics/Logger';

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
        } catch (e) {
          Logger.warn('YouTubeHandler', 'Native YouTube URL open failed, falling back to web', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
        await Linking.openURL(webUrl);
        return { success: true, message: 'Opening YouTube.', openedUrl: webUrl, fallbackOccurred: true };
      }

      case 'search':
      case 'play':
      case 'search_and_play': {
        const ordinal = ((details as Record<string, unknown>).ordinal as string) || (details.index !== undefined ? `${(details.index ?? 0) + 1}th` : '');
        if (action === 'play' && ordinal && !query) {
          return {
            success: false,
            evidenceLevel: 'FAILED',
            message: `Cannot play the ${ordinal} video via intent alone; UI observation and node selection are required.`,
          };
        }

        const encoded = encodeURIComponent(query);
        const nativeUrl = `vnd.youtube://results?search_query=${encoded}`;
        const webUrl = `https://www.youtube.com/results?search_query=${encoded}`;

        try {
          if (await Linking.canOpenURL(nativeUrl)) {
            await Linking.openURL(nativeUrl);
            return {
              success: true,
              message: action === 'search_and_play'
                ? `Opening YouTube and searching for ${query}.`
                : `Searching YouTube for "${query}".`,
              openedUrl: nativeUrl,
            };
          }
        } catch (e) {
          Logger.warn('YouTubeHandler', 'Native YouTube search failed, falling back to web', {
            error: e instanceof Error ? e.message : String(e),
          });
        }

        await Linking.openURL(webUrl);
        return {
          success: true,
          message: action === 'search_and_play'
            ? `Opening YouTube and searching for ${query}.`
            : `Opening YouTube search for "${query}".`,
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
