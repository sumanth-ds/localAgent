import { RiskTier, PolicyDecision, PolicyEvaluationResult } from '../../types/automationTransaction';

/**
 * Deterministic Security Policy Engine (Subsystem 4 & 5).
 *
 * Enforces that LLM-generated proposals are strictly validated against deterministic
 * risk tiers. The LLM can never self-authorize high-risk or destructive actions.
 */
export class DeterministicPolicyEngine {
  private static readonly LOW_RISK_ACTIONS = new Set([
    'OPEN_APP', 'LAUNCH_APP', 'SWITCH_APP',
    'BACK', 'HOME', 'RECENTS',
    'INSPECT_SCREEN', 'READ_SCREEN',
    'UI_SCROLL', 'SWIPE', 'SEARCH_APP',
  ]);

  private static readonly MEDIUM_RISK_ACTIONS = new Set([
    'OPEN_SETTINGS', 'UI_CLICK', 'UI_TYPE',
    'PLAY_MEDIA', 'SEARCH_YOUTUBE', 'SEARCH_WEB',
  ]);

  private static readonly HIGH_RISK_ACTIONS = new Set([
    'SEND_SMS', 'CALL_PHONE', 'MAKE_CALL',
    'SET_ALARM', 'SCHEDULE_ALARM',
    'MODIFY_SETTINGS', 'CHANGE_WIFI', 'TOGGLE_BLUETOOTH',
  ]);

  private static readonly DESTRUCTIVE_ACTIONS = new Set([
    'DELETE_FILE', 'CLEAR_DATA', 'UNINSTALL_APP',
    'FORCE_STOP_APP', 'FACTORY_RESET', 'PURCHASE',
  ]);

  static evaluate(action: string, target?: string | null): PolicyEvaluationResult {
    const upper = (action || '').trim().toUpperCase();

    if (this.DESTRUCTIVE_ACTIONS.has(upper)) {
      return {
        action: upper,
        riskTier: 'DESTRUCTIVE',
        decision: 'REQUIRE_BIOMETRIC_AUTH',
        reason: `Action '${upper}' is destructive and requires biometric authorization.`,
      };
    }

    if (this.HIGH_RISK_ACTIONS.has(upper)) {
      return {
        action: upper,
        riskTier: 'HIGH',
        decision: 'REQUIRE_VOICE_CONFIRMATION',
        reason: `Action '${upper}' modifies external state or incurs communication costs.`,
      };
    }

    if (this.MEDIUM_RISK_ACTIONS.has(upper)) {
      const isSensitive = target && /bank|wallet|auth|password|pin/i.test(target);
      if (isSensitive) {
        return {
          action: upper,
          riskTier: 'HIGH',
          decision: 'REQUIRE_VOICE_CONFIRMATION',
          reason: `Target '${target}' is classified as a sensitive financial or authentication context.`,
        };
      }
      return {
        action: upper,
        riskTier: 'MEDIUM',
        decision: 'ALLOW',
        reason: `Action '${upper}' is standard user interaction.`,
      };
    }

    if (this.LOW_RISK_ACTIONS.has(upper)) {
      return {
        action: upper,
        riskTier: 'LOW',
        decision: 'ALLOW',
        reason: `Action '${upper}' is safe navigation or read-only screen inspection.`,
      };
    }

    // Default deny unknown actions
    return {
      action: upper,
      riskTier: 'HIGH',
      decision: 'DENY',
      reason: `Action '${upper}' is not in the recognized action allowlist.`,
    };
  }

  static validateConfirmation(utterance: string, pendingTransactionId?: string | null): boolean {
    if (!pendingTransactionId) {
      return false;
    }
    const normalized = (utterance || '').trim().toLowerCase();
    const isAffirmative = /^(yes|yeah|yep|proceed|confirm|do it|sure|okay|ok)$/i.test(normalized);
    return isAffirmative;
  }
}
