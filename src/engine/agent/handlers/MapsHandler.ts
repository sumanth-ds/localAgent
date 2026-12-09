import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { Logger } from '../../diagnostics/Logger';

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
          return {
            success: true,
            handedOff: true,
            handedOffApp: 'Google Maps',
            evidenceLevel: 'HANDED_OFF',
            message: 'Opening Google Maps.',
            openedUrl: defaultGeo,
          };
        }
      } catch (e) {
        Logger.warn('MapsHandler', 'Default geo URL failed, falling back to web', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
      await Linking.openURL(webUrl);
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Google Maps',
        evidenceLevel: 'HANDED_OFF',
        message: 'Opening Google Maps.',
        openedUrl: webUrl,
        fallbackOccurred: true,
      };
    }

    const encoded = encodeURIComponent(query);
    const geoUrl = `geo:0,0?q=${encoded}`;
    const webUrl = `https://maps.google.com/?q=${encoded}`;

    try {
      if (await Linking.canOpenURL(geoUrl)) {
        await Linking.openURL(geoUrl);
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'Google Maps',
          evidenceLevel: 'HANDED_OFF',
          message: `Opened Maps for "${query}".`,
          openedUrl: geoUrl,
        };
      }
    } catch (e) {
      Logger.warn('MapsHandler', 'Geo URL failed, falling back to web', {
        error: e instanceof Error ? e.message : String(e),
      });
    }

    await Linking.openURL(webUrl);
    return {
      success: true,
      handedOff: true,
      handedOffApp: 'Google Maps',
      evidenceLevel: 'HANDED_OFF',
      message: `Opened Google Maps for "${query}".`,
      openedUrl: webUrl,
      fallbackOccurred: true,
    };
  }
}
