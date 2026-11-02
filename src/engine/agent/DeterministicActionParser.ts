import type { DeviceActionPayload, DeviceActionType } from '../../types/deviceAutomation';
import { DeviceContextTracker } from './DeviceContextTracker';

export class DeterministicActionParser {
  private static APP_LAUNCH_REGEX = /^(?:open\s+my|go\s+to\s+my|go\s+to|open|launch|start)\s+(.+)$/i;
  private static APP_CLOSE_REGEX = /^(?:force\s+stop|close|kill|exit|quit)\s+(.+)$/i;
  private static SWITCH_APP_REGEX = /^(?:switch\s+to|switch\s+app\s+to)\s+(.+)$/i;

  public static parse(utterance: string): DeviceActionPayload | null {
    const raw = utterance.trim();
    if (!raw) return null;

    // Clean conversational fluff like "hey agent", "please", "can you"
    const cleaned = raw
      .replace(/^(?:hey\s+agent|ok\s+agent|agent|please|can\s+you|could\s+you)\s*[,:\s]*/i, '')
      .replace(/[.?!,;:]+$/, '')
      .trim();

    const lower = cleaned.toLowerCase();
    const contextTracker = DeviceContextTracker.getInstance();

    // ─── 1. Navigation Controller Actions ─────────────────────────────────────
    if (lower === 'back' || lower === 'go back' || lower === 'take me back') {
      return {
        action: 'BACK',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'home' || lower === 'go home' || lower === 'go to home' || lower === 'take me home') {
      return {
        action: 'HOME',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'recents' || lower === 'show recents' || lower === 'recent apps' || lower === 'app switcher') {
      return {
        action: 'RECENTS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    // ─── 2. Dedicated Settings Controller Actions ─────────────────────────────
    if (lower === 'open wifi settings' || lower === 'open wi-fi settings' || lower === 'wifi settings' || lower === 'wi-fi settings') {
      return {
        action: 'OPEN_WIFI_SETTINGS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'open bluetooth settings' || lower === 'bluetooth settings' || lower === 'bluetooth') {
      return {
        action: 'OPEN_BLUETOOTH_SETTINGS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'open location settings' || lower === 'location settings' || lower === 'gps settings') {
      return {
        action: 'OPEN_LOCATION_SETTINGS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'open accessibility settings' || lower === 'accessibility settings' || lower === 'accessibility') {
      return {
        action: 'OPEN_ACCESSIBILITY_SETTINGS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'open notification settings' || lower === 'notification settings' || lower === 'notifications') {
      return {
        action: 'OPEN_NOTIFICATION_SETTINGS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'open settings' || lower === 'go to settings' || lower === 'settings') {
      return {
        action: 'OPEN_SETTINGS',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    // ─── 3. Contextual Close / Force Stop Actions ("close it", "close WhatsApp") ──
    const closeMatch = cleaned.match(this.APP_CLOSE_REGEX);
    if (closeMatch) {
      let target = closeMatch[1].trim();
      target = contextTracker.resolveTargetReference(target) || target;

      return {
        action: 'FORCE_STOP_APP',
        target,
        riskLevel: 'MEDIUM',
        confidence: 0.95,
        requiresConfirmation: false,
      };
    }

    // ─── 4. App Launch Actions ("Open WhatsApp", "Launch Chrome", etc.) ───────
    const launchMatch = cleaned.match(this.APP_LAUNCH_REGEX);
    if (launchMatch) {
      let target = launchMatch[1].trim();
      target = target.replace(/^(?:my|the)\s+/i, '').trim();
      target = contextTracker.resolveTargetReference(target) || target;

      // Handle special settings sub-clauses if matched through "open ..."
      const targetLower = target.toLowerCase();
      if (targetLower === 'settings') return { action: 'OPEN_SETTINGS', riskLevel: 'LOW', confidence: 1.0, requiresConfirmation: false };
      if (targetLower === 'wifi' || targetLower === 'wi-fi') return { action: 'OPEN_WIFI_SETTINGS', riskLevel: 'LOW', confidence: 1.0, requiresConfirmation: false };
      if (targetLower === 'bluetooth') return { action: 'OPEN_BLUETOOTH_SETTINGS', riskLevel: 'LOW', confidence: 1.0, requiresConfirmation: false };

      // If user is referring to a specific person's contact, do not treat as app launch
      if (/\bcontacts?\b/i.test(targetLower) && targetLower !== 'contacts' && targetLower !== 'contacts app') {
        return null;
      }

      return {
        action: 'OPEN_APP',
        target,
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    // ─── 5. Switch App Actions ───────────────────────────────────────────────
    const switchMatch = cleaned.match(this.SWITCH_APP_REGEX);
    if (switchMatch) {
      let target = switchMatch[1].trim();
      target = contextTracker.resolveTargetReference(target) || target;

      return {
        action: 'SWITCH_APP',
        target,
        riskLevel: 'LOW',
        confidence: 0.95,
        requiresConfirmation: false,
      };
    }

    // ─── 6. UI Automation Commands ───────────────────────────────────────────
    const tapMatch = cleaned.match(/^(?:tap|click|press)\s+(.+)$/i);
    if (tapMatch) {
      let target = tapMatch[1].trim();
      // Check for ordinal reference e.g. "tap the second one"
      const ordinalTarget = contextTracker.resolveOrdinalReference(target);
      if (ordinalTarget) {
        target = ordinalTarget;
      }

      return {
        action: 'UI_CLICK',
        target,
        riskLevel: 'LOW',
        confidence: 0.95,
        requiresConfirmation: false,
      };
    }

    const typeMatch = cleaned.match(/^(?:type|enter|write)\s+["']?([^"']+)["']?(?:\s+in(?:to)?\s+(.+))?$/i);
    if (typeMatch) {
      const textToType = typeMatch[1].trim();
      const targetField = typeMatch[2]?.trim();

      return {
        action: 'UI_TYPE',
        target: targetField,
        parameters: { text: textToType },
        riskLevel: 'MEDIUM',
        confidence: 0.95,
        requiresConfirmation: false,
      };
    }

    if (lower === 'scroll down' || lower === 'swipe down') {
      return {
        action: 'UI_SCROLL',
        parameters: { direction: 'forward' },
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'scroll up' || lower === 'swipe up') {
      return {
        action: 'UI_SCROLL',
        parameters: { direction: 'backward' },
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    if (lower === 'clear text' || lower === 'delete text') {
      return {
        action: 'UI_CLEAR_TEXT',
        riskLevel: 'LOW',
        confidence: 1.0,
        requiresConfirmation: false,
      };
    }

    // ─── 7. Share Action ─────────────────────────────────────────────────────
    const shareMatch = cleaned.match(/^share\s+(.+)$/i);
    if (shareMatch) {
      return {
        action: 'SHARE',
        target: shareMatch[1].trim(),
        riskLevel: 'LOW',
        confidence: 0.95,
        requiresConfirmation: false,
      };
    }

    return null;
  }

  public static canHandle(utterance: string): boolean {
    return DeterministicActionParser.parse(utterance) !== null;
  }
}
