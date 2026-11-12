import type { IconName } from '../../../components/AppIcon';
import type { SemanticTone } from '../themeHelpers';

export interface NetworkActivityMeta {
  icon: IconName;
  tone: SemanticTone;
}

/**
 * Formats byte count to a MB string with 2 decimal places.
 */
export function formatBytesToMB(bytes: number): string {
  const safeBytes = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Maps network activity type to a consistent icon and theme-derived semantic tone.
 */
export function getNetworkActivityMeta(type: string): NetworkActivityMeta {
  switch (type) {
    case 'download':
      return { icon: 'hard-drive', tone: 'primary' };
    case 'upload':
      return { icon: 'send', tone: 'secondary' };
    case 'api_call':
      return { icon: 'globe', tone: 'warning' };
    case 'sync':
      return { icon: 'refresh', tone: 'primary' };
    case 'inference':
      return { icon: 'zap', tone: 'primary' };
    default:
      return { icon: 'activity', tone: 'neutral' };
  }
}
