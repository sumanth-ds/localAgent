import { Logger } from '../../diagnostics/Logger';

/**
 * Safe platform helper that works in both React Native runtime and Node test environments
 * without causing syntax/Flow parse errors on react-native package index.
 */
export function getPlatformOS(): string {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return 'android';
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native');
    if (rn?.Platform?.OS) {
      return rn.Platform.OS;
    }
  } catch (e) {
    Logger.debug('PlatformHelper', 'react-native require failed in environment; falling back to android', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
  return 'android';
}
