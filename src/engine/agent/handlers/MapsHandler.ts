import { Linking } from 'react-native';
import { BaseAppHandler, type HandlerResult } from './BaseAppHandler';
import type { ActionDetails, AppTarget } from '../../../types/agentControl';
import { Logger } from '../../diagnostics/Logger';
import { ScreenAgentLoop } from '../ScreenAgentLoop';
import { NativeScreenPerceptionAdapter } from '../NativeScreenPerceptionAdapter';
import { RuntimeFactory } from '../../ai/RuntimeFactory';

export class MapsHandler extends BaseAppHandler {
  readonly app: AppTarget = 'maps';

  async handle(action: string, details: ActionDetails): Promise<HandlerResult> {
    const query = details.query || '';
    const instruction = ((details as Record<string, unknown>).instruction as string) || '';

    if (!query && !instruction) {
      const defaultGeo = 'geo:0,0';
      const webUrl = 'https://maps.google.com';
      try {
        await Linking.openURL(defaultGeo);
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'Google Maps',
          evidenceLevel: 'HANDED_OFF',
          message: 'Opening Google Maps.',
          openedUrl: defaultGeo,
        };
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

    const encoded = encodeURIComponent(query || instruction);
    const navUrl = `google.navigation:q=${encoded}`;
    const geoUrl = `geo:0,0?q=${encoded}`;
    const webUrl = `https://maps.google.com/?q=${encoded}`;

    if (action === 'navigate' && query) {
      try {
        await Linking.openURL(navUrl);
        return {
          success: true,
          handedOff: true,
          handedOffApp: 'Google Maps',
          evidenceLevel: 'HANDED_OFF',
          message: `Starting Google Maps navigation to "${query}".`,
          openedUrl: navUrl,
        };
      } catch (e) {
        Logger.warn('MapsHandler', 'google.navigation URL failed, trying geo URL', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    try {
      await Linking.openURL(geoUrl);
      const adapter = new NativeScreenPerceptionAdapter();
      if (instruction && adapter.isAccessibilityAvailable() && RuntimeFactory.getRuntime().isReady()) {
        const loopRes = await new ScreenAgentLoop().run(instruction, adapter);
        return {
          success: loopRes.success,
          handedOff: true,
          handedOffApp: 'Google Maps',
          evidenceLevel: loopRes.success ? 'VERIFIED_COMPLETED' : 'HANDED_OFF',
          message: loopRes.message,
          openedUrl: geoUrl,
        };
      }
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Google Maps',
        evidenceLevel: 'HANDED_OFF',
        message: `Opened Maps for "${query || instruction}".`,
        openedUrl: geoUrl,
      };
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
      message: `Opened Google Maps for "${query || instruction}".`,
      openedUrl: webUrl,
      fallbackOccurred: true,
    };
  }
}
