import type {
  AgentAction,
  DistributionProfile,
  ExecutionMethod,
  NetworkRequirement,
  ProposedAction,
  RiskTier,
} from '../contracts/AgentAction';
import { CapabilityPolicy } from '../capabilities/CapabilityPolicy';

export interface AuthorizationEvaluation {
  allowed: boolean;
  action?: AgentAction;
  reason?: string;
}

/**
 * Deterministic authorization gateway.
 * AgentPlanner proposes untrusted actions; ActionAuthorizationService validates
 * parameters, risk tier, reversibility, target sensitivity, and confirmation policy.
 */
export class ActionAuthorizationService {
  private static readonly TIER_4_OPERATIONS = new Set([
    'DELETE_FILE',
    'DELETE_EVENT',
    'DELETE_CONTACT',
    'CLEAR_DATA',
    'UNINSTALL_APP',
    'FACTORY_RESET',
    'PURCHASE',
  ]);

  private static readonly TIER_3_OPERATIONS = new Set([
    'SEND_SMS',
    'SEND_EMAIL',
    'SEND_WHATSAPP',
    'CALL_PHONE',
    'MAKE_CALL',
    'MODIFY_SETTINGS',
  ]);

  private static readonly SENSITIVE_TARGET_PATTERN = /bank|wallet|pay|auth|password|pin|otp/i;

  static evaluate(params: {
    actionId: string;
    proposed: ProposedAction;
    selectedMethod: ExecutionMethod;
    networkRequirement: NetworkRequirement;
    distributionProfile: DistributionProfile;
    networkAllowed: boolean;
    packageName?: string;
  }): AuthorizationEvaluation {
    const operation = params.proposed.operation.trim().toUpperCase();
    const policy = CapabilityPolicy.evaluate({
      operation,
      method: params.selectedMethod,
      distributionProfile: params.distributionProfile,
      networkRequirement: params.networkRequirement,
      networkAllowed: params.networkAllowed,
    });

    if (!policy.allowed) {
      return { allowed: false, reason: policy.reason };
    }

    const target = params.proposed.target?.trim();
    const isSensitiveTarget = Boolean(target && this.SENSITIVE_TARGET_PATTERN.test(target));

    let riskTier: RiskTier = 'TIER_2_REVERSIBLE';
    let isReversible = true;
    let requiresPhysicalConfirmation = false;
    let requiresBiometricAuth = false;

    if (this.TIER_4_OPERATIONS.has(operation)) {
      riskTier = 'TIER_4_DESTRUCTIVE';
      isReversible = false;
      requiresPhysicalConfirmation = true;
      requiresBiometricAuth = true;
    } else if (this.TIER_3_OPERATIONS.has(operation) || isSensitiveTarget) {
      riskTier = 'TIER_3_EXTERNAL';
      isReversible = false;
      requiresPhysicalConfirmation = true;
      requiresBiometricAuth = isSensitiveTarget;
    } else if (
      operation === 'OPEN_APP' ||
      operation === 'OPEN_SETTINGS' ||
      operation === 'SEARCH_VIDEO' ||
      operation === 'OPEN_COMPOSE' ||
      operation === 'PREPARE_MESSAGE' ||
      operation === 'GET_BATTERY'
    ) {
      riskTier = 'TIER_1_READ';
      isReversible = true;
    }

    return {
      allowed: true,
      action: {
        actionId: params.actionId,
        app: params.proposed.app.trim().toLowerCase(),
        packageName: params.packageName,
        operation,
        target,
        parameters: { ...params.proposed.parameters },
        executionMethod: params.selectedMethod,
        networkRequirement: params.networkRequirement,
        riskTier,
        requiresPhysicalConfirmation,
        requiresBiometricAuth,
        isReversible,
      },
    };
  }
}
