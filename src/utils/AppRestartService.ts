import { DevSettings, Platform } from 'react-native';
import ExpoAgentTools from '../../modules/expo-agent-tools/src';
import { Logger } from '../engine/diagnostics/Logger';

/**
 * Automatically reloads or restarts the application after backend/model installation.
 */
export async function restartApp(): Promise<void> {
  Logger.info('AppRestartService', 'Initiating application restart');

  // 1. Try native Android restart
  try {
    if (ExpoAgentTools && typeof ExpoAgentTools.restartApp === 'function') {
      const restarted = ExpoAgentTools.restartApp();
      if (restarted) return;
    }
  } catch (error) {
    Logger.warn('AppRestartService', 'Native restart invocation failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  // 2. Try DevSettings reload (Expo dev client / development bundle)
  try {
    if (DevSettings && typeof DevSettings.reload === 'function') {
      DevSettings.reload();
      return;
    }
  } catch (error) {
    Logger.warn('AppRestartService', 'DevSettings reload failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  // 3. Web reload fallback
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.reload) {
    window.location.reload();
  }
}
