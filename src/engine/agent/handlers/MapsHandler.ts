import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';

export class MapsHandler extends BaseAppHandler {
  readonly app: AppTarget = 'maps';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const query = details.query || '';

    if (!query) {
      const defaultGeo = 'geo:0,0';
      const webUrl = 'https://maps.google.com';
      try {
        if (await Linking.canOpenURL(defaultGeo)) {
          await Linking.openURL(defaultGeo);
          return { success: true, message: 'Opening Google Maps.', openedUrl: defaultGeo };
        }
      } catch {}
      await Linking.openURL(webUrl);
      return { success: true, message: 'Opening Google Maps.', openedUrl: webUrl, fallbackOccurred: true };
    }

    const encoded = encodeURIComponent(query);
    const geoUrl = `geo:0,0?q=${encoded}`;
    const webUrl = `https://maps.google.com/?q=${encoded}`;

    try {
      if (await Linking.canOpenURL(geoUrl)) {
        await Linking.openURL(geoUrl);
        return {
          success: true,
          message: `Searching Maps for "${query}".`,
          openedUrl: geoUrl,
        };
      }
    } catch {}

    await Linking.openURL(webUrl);
    return {
      success: true,
      message: `Opening Google Maps for "${query}".`,
      openedUrl: webUrl,
      fallbackOccurred: true,
    };
  }
}
