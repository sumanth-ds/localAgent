import type { AppTheme } from '../../../shared/theme';

export type SemanticTone = 'primary' | 'secondary' | 'warning' | 'danger' | 'neutral';

export interface ToneColors {
  text: string;
  background: string;
  border: string;
}

/**
 * Converts a 3- or 6-digit hex color string into an rgba() string with the given alpha.
 * Falls back to the input string if it is not a hex color.
 */
export function withAlpha(color: string, alpha: number): string {
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  const trimmed = color.trim();
  if (!trimmed.startsWith('#')) {
    return color;
  }

  let hex = trimmed.slice(1);
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (hex.length !== 6) {
    return color;
  }

  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return color;
  }

  return `rgba(${r}, ${g}, ${b}, ${clampedAlpha})`;
}

/**
 * Maps a semantic UI tone strictly onto the active AppTheme palette without introducing extra colors.
 */
export function getSemanticToneColors(theme: AppTheme, tone: SemanticTone = 'neutral'): ToneColors {
  switch (tone) {
    case 'primary':
      return {
        text: theme.accentPrimary,
        background: theme.activeTabBg,
        border: theme.accentPrimary,
      };
    case 'secondary':
      return {
        text: theme.accentSecondary,
        background: withAlpha(theme.accentSecondary, 0.14),
        border: theme.accentSecondary,
      };
    case 'warning':
      return {
        text: theme.accentWarning,
        background: withAlpha(theme.accentWarning, 0.14),
        border: theme.accentWarning,
      };
    case 'danger':
      return {
        text: theme.accentDanger,
        background: withAlpha(theme.accentDanger, 0.14),
        border: theme.accentDanger,
      };
    case 'neutral':
    default:
      return {
        text: theme.textSecondary,
        background: theme.chipBg,
        border: theme.border,
      };
  }
}

/**
 * Returns consistent Switch colors derived strictly from the active theme.
 */
export function getSwitchColors(theme: AppTheme): {
  thumbColor: string;
  trackColor: { false: string; true: string };
} {
  return {
    thumbColor: theme.primaryActionText,
    trackColor: {
      false: theme.border,
      true: theme.accentPrimary,
    },
  };
}

/**
 * Formats byte counts into a human-readable string (B, KB, MB, GB).
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}
