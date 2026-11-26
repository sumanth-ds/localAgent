import type {
  DistributionProfile,
  ExecutionMethod,
  NetworkRequirement,
} from '../contracts/AgentAction';

export interface CapabilityPolicyDecision {
  allowed: boolean;
  reason?: string;
}

/**
 * Deterministic capability policy enforcing distribution-profile and network rules.
 */
export class CapabilityPolicy {
  private static readonly UNSUPPORTED_OPERATIONS = new Set([
    'FORCE_STOP_APP',
    'CLEAR_DATA',
    'UNINSTALL_APP',
    'FACTORY_RESET',
    'PURCHASE',
  ]);

  static evaluate(params: {
    operation: string;
    method: ExecutionMethod;
    distributionProfile: DistributionProfile;
    networkRequirement: NetworkRequirement;
    networkAllowed: boolean;
  }): CapabilityPolicyDecision {
    const op = params.operation.trim().toUpperCase();

    if (this.UNSUPPORTED_OPERATIONS.has(op)) {
      return {
        allowed: false,
        reason: `Operation '${op}' is not supported by Kyvanta's public Android policy.`,
      };
    }

    if (params.distributionProfile === 'play' && params.method === 'ACCESSIBILITY') {
      return {
        allowed: false,
        reason: 'General-purpose Accessibility UI automation is prohibited in the Google Play build.',
      };
    }

    if (op === 'SEND_SMS' && params.method !== 'ANDROID_INTENT' && params.method !== 'USER_MEDIATED_UI') {
      return {
        allowed: false,
        reason: 'Direct SEND_SMS API is disabled in V1; use user-mediated SMS handoff instead.',
      };
    }

    if (params.networkRequirement === 'EXTERNAL_SERVICE' && !params.networkAllowed) {
      return {
        allowed: false,
        reason: 'External network connectivity is disabled or unavailable for this operation.',
      };
    }

    return { allowed: true };
  }
}
