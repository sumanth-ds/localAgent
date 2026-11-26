import { NativeModules, Platform } from 'react-native';
import { Logger } from '../../engine/diagnostics/Logger';

export interface ClipboardCopyResult {
  copied: boolean;
  error?: string;
}

type OptionalClipboardModule = {
  setStringAsync?: (text: string) => Promise<boolean>;
  setString?: (text: string) => void;
};

function resolveNativeClipboard(): OptionalClipboardModule | null {
  try {
    const expoClipboard = (NativeModules as Record<string, unknown>)?.ExpoClipboard as
      | OptionalClipboardModule
      | undefined;
    if (expoClipboard && (expoClipboard.setStringAsync || expoClipboard.setString)) {
      return expoClipboard;
    }

    const rnClipboard = (NativeModules as Record<string, unknown>)?.RNCClipboard as
      | OptionalClipboardModule
      | undefined;
    if (rnClipboard && (rnClipboard.setStringAsync || rnClipboard.setString)) {
      return rnClipboard;
    }

    const legacyClipboard = (NativeModules as Record<string, unknown>)?.Clipboard as
      | OptionalClipboardModule
      | undefined;
    if (legacyClipboard && (legacyClipboard.setStringAsync || legacyClipboard.setString)) {
      return legacyClipboard;
    }
  } catch (error) {
    Logger.warn('ClipboardService', 'Failed to inspect native clipboard modules', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return null;
}

/**
 * Isolated clipboard service abstraction.
 * Never reports success unless a native clipboard write actually succeeds.
 */
export class ClipboardService {
  static async copyText(text: string): Promise<ClipboardCopyResult> {
    if (!text) {
      return { copied: false, error: 'Nothing to copy' };
    }

    // Web / Electron fallback when running in a browser context
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(text);
        return { copied: true };
      } catch (error) {
        return {
          copied: false,
          error: error instanceof Error ? error.message : 'Clipboard write failed',
        };
      }
    }

    const nativeModule = resolveNativeClipboard();
    if (!nativeModule) {
      return {
        copied: false,
        error: 'Clipboard is unavailable on this build',
      };
    }

    try {
      if (typeof nativeModule.setStringAsync === 'function') {
        await nativeModule.setStringAsync(text);
        return { copied: true };
      }
      if (typeof nativeModule.setString === 'function') {
        nativeModule.setString(text);
        return { copied: true };
      }
      return { copied: false, error: 'Clipboard method unavailable' };
    } catch (error) {
      Logger.warn('ClipboardService', 'Clipboard copy failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        copied: false,
        error: error instanceof Error ? error.message : 'Clipboard write failed',
      };
    }
  }
}
