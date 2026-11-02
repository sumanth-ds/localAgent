/**
 * Safe platform helper that works in both React Native runtime and Node test environments
 * without causing syntax/Flow parse errors on react-native package index.
 */
export function getPlatformOS(): string {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return 'android';
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    if (rn?.Platform?.OS) {
      return rn.Platform.OS;
    }
  } catch {
    // Fallback to target mobile OS
  }
  return 'android';
}
