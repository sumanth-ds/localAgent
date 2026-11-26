import type { DistributionProfile } from '../contracts/AgentAction';
import type { CapabilityAvailability } from '../contracts/ExecutionResult';

export interface PermissionEvaluationInput {
  supported: boolean;
  distributionProfile: DistributionProfile;
  allowedProfiles: DistributionProfile[];
  requiredPermissions: string[];
  grantedPermissions: Set<string>;
  requiresSpecialAccess?: boolean;
  specialAccessGranted?: boolean;
  requiresSystemRole?: boolean;
  systemRoleSatisfied?: boolean;
}

/**
 * Evaluates multi-factor capability availability rather than collapsing to a single boolean.
 */
export class PermissionPolicy {
  static evaluate(input: PermissionEvaluationInput): CapabilityAvailability {
    const distributionAllowed = input.allowedProfiles.includes(input.distributionProfile);
    const missingPermissions = input.requiredPermissions.filter(
      (perm) => !input.grantedPermissions.has(perm)
    );
    const permissionGranted = missingPermissions.length === 0;
    const specialAccessGranted = input.requiresSpecialAccess ? Boolean(input.specialAccessGranted) : true;
    const systemRoleSatisfied = input.requiresSystemRole ? Boolean(input.systemRoleSatisfied) : true;

    const currentlyExecutable =
      input.supported &&
      distributionAllowed &&
      permissionGranted &&
      specialAccessGranted &&
      systemRoleSatisfied;

    let reason: string | undefined;
    if (!input.supported) {
      reason = 'Operation is not supported on this device.';
    } else if (!distributionAllowed) {
      reason = `Operation is not permitted in the ${input.distributionProfile} distribution.`;
    } else if (!permissionGranted) {
      reason = `Missing required permission(s): ${missingPermissions.join(', ')}.`;
    } else if (!specialAccessGranted) {
      reason = 'Required special Android access is not granted.';
    } else if (!systemRoleSatisfied) {
      reason = 'Required Android system role is not held.';
    }

    return {
      supported: input.supported,
      permissionGranted,
      specialAccessGranted,
      systemRoleSatisfied,
      distributionAllowed,
      currentlyExecutable,
      reason,
    };
  }
}
