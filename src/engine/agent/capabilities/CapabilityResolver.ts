import type {
  DistributionProfile,
  ExecutionMethod,
  NetworkRequirement,
} from '../contracts/AgentAction';
import type { CapabilityDecision } from '../contracts/ExecutionResult';
import { CapabilityPolicy } from './CapabilityPolicy';
import { PermissionPolicy } from './PermissionPolicy';

export interface CapabilitySpec {
  app: string;
  operation: string;
  preferredMethods: ExecutionMethod[];
  supportedProfiles: DistributionProfile[];
  networkRequirement: NetworkRequirement;
  requiredPermissions: string[];
  requiresSpecialAccess?: boolean;
  requiresSystemRole?: boolean;
}

/**
 * Selects the highest-priority permitted ExecutionMethod for an operation
 * without silently falling back to prohibited Accessibility automation on Play.
 */
export class CapabilityResolver {
  static resolve(params: {
    spec: CapabilitySpec;
    distributionProfile: DistributionProfile;
    networkAllowed: boolean;
    grantedPermissions: Set<string>;
    specialAccessGranted?: boolean;
    systemRoleSatisfied?: boolean;
  }): CapabilityDecision {
    const availability = PermissionPolicy.evaluate({
      supported: true,
      distributionProfile: params.distributionProfile,
      allowedProfiles: params.spec.supportedProfiles,
      requiredPermissions: params.spec.requiredPermissions,
      grantedPermissions: params.grantedPermissions,
      requiresSpecialAccess: params.spec.requiresSpecialAccess,
      specialAccessGranted: params.specialAccessGranted,
      requiresSystemRole: params.spec.requiresSystemRole,
      systemRoleSatisfied: params.systemRoleSatisfied,
    });

    if (!availability.currentlyExecutable) {
      return {
        allowed: false,
        availability,
        reason: availability.reason,
      };
    }

    for (const method of params.spec.preferredMethods) {
      const policy = CapabilityPolicy.evaluate({
        operation: params.spec.operation,
        method,
        distributionProfile: params.distributionProfile,
        networkRequirement: params.spec.networkRequirement,
        networkAllowed: params.networkAllowed,
      });
      if (policy.allowed) {
        return {
          allowed: true,
          availability,
          selectedMethod: method,
        };
      }
    }

    return {
      allowed: false,
      availability: {
        ...availability,
        currentlyExecutable: false,
        reason: `No permitted execution method available for ${params.spec.app}:${params.spec.operation} on ${params.distributionProfile}.`,
      },
      reason: `No permitted execution method available for ${params.spec.app}:${params.spec.operation} on ${params.distributionProfile}.`,
    };
  }
}
