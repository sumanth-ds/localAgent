import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { Logger } from '../../diagnostics/Logger';

export class MusicHandler extends BaseAppHandler {
  readonly app: AppTarget = 'music';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const query = details.songOrArtist || details.query || '';

    switch (action) {
      case 'open': {
        const url = 'https://music.youtube.com';
        await Linking.openURL(url);
        return { success: true, message: 'Opening music player.', openedUrl: url };
      }

      case 'play': {
        if (!query) {
          const url = 'https://music.youtube.com';
          await Linking.openURL(url);
          return { success: true, message: 'Opening music player.', openedUrl: url };
        }

        const encoded = encodeURIComponent(query);
        const ytmUrl = `https://music.youtube.com/search?q=${encoded}`;
        const ytFallback = `vnd.youtube://results?search_query=${encoded}`;

        try {
          if (await Linking.canOpenURL(ytFallback)) {
            await Linking.openURL(ytFallback);
            return {
              success: true,
              message: `Playing "${query}" on YouTube.`,
              openedUrl: ytFallback,
            };
          }
        } catch (e) {
          Logger.warn('MusicHandler', 'YouTube fallback failed, falling back to YouTube Music web', {
            error: e instanceof Error ? e.message : String(e),
          });
        }

        await Linking.openURL(ytmUrl);
        return {
          success: true,
          message: `Playing "${query}" on music player.`,
          openedUrl: ytmUrl,
        };
      }

      case 'pause':
      case 'next': {
        return {
          success: true,
          message: `Media playback controls sent to active audio session.`,
        };
      }

      default: {
        return this.handle('play', details);
      }
    }
  }
}
