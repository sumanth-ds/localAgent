import type { AgentAction } from '../agent/contracts/AgentAction';
import type { ExecutionContext } from '../agent/contracts/ExecutionContext';
import type { CapabilityDecision, ExecutionResult } from '../agent/contracts/ExecutionResult';
import { AppCapabilityRegistry } from '../agent/AppCapabilityRegistry';
import { CapabilityResolver } from '../agent/capabilities/CapabilityResolver';
import { GmailIntentAdapter } from '../../integrations/gmail/GmailIntentAdapter';
import { YouTubeNavigationAdapter } from '../../integrations/youtube/YouTubeNavigationAdapter';
import { WhatsAppIntentAdapter } from '../../integrations/whatsapp/WhatsAppIntentAdapter';
import { SettingsAdapter } from '../../integrations/settings/SettingsAdapter';
import type { AppCapability } from '../../types/agentControl';

export interface IApplicationAutomationEngine {
  getCapabilities(): Promise<AppCapability[]>;
  canExecute(action: AgentAction, context: ExecutionContext): Promise<CapabilityDecision>;
  execute(action: AgentAction, context: ExecutionContext): Promise<ExecutionResult>;
}

/**
 * Narrow, distribution-aware Application Automation Engine unifying app integrations.
 */
export class ApplicationAutomationEngine implements IApplicationAutomationEngine {
  private static instance: ApplicationAutomationEngine | null = null;
  private registry = AppCapabilityRegistry.getInstance();

  static getInstance(): ApplicationAutomationEngine {
    if (!this.instance) {
      this.instance = new ApplicationAutomationEngine();
    }
    return this.instance;
  }

  async getCapabilities(): Promise<AppCapability[]> {
    return this.registry.getAllCapabilities();
  }

  async canExecute(action: AgentAction, context: ExecutionContext): Promise<CapabilityDecision> {
    return CapabilityResolver.resolve({
      spec: {
        app: action.app,
        operation: action.operation,
        preferredMethods: [action.executionMethod],
        supportedProfiles: action.executionMethod === 'ACCESSIBILITY' ? ['direct'] : ['play', 'direct'],
        networkRequirement: action.networkRequirement,
        requiredPermissions: [],
      },
      distributionProfile: context.distributionProfile,
      networkAllowed: context.networkAllowed,
      grantedPermissions: new Set<string>(),
    });
  }

  async execute(action: AgentAction, context: ExecutionContext): Promise<ExecutionResult> {
    const decision = await this.canExecute(action, context);
    if (!decision.allowed) {
      return {
        schemaVersion: 1,
        success: false,
        status: 'CAPABILITY_DENIED',
        executionMethod: action.executionMethod,
        evidenceLevel: 'NOT_ATTEMPTED',
        message: decision.reason || 'Action not permitted by distribution or capability policy.',
        verified: false,
        errorCode: 'CAPABILITY_DENIED',
      };
    }

    switch (action.app) {
      case 'gmail':
      case 'email':
        return GmailIntentAdapter.execute(action, context);
      case 'youtube':
        return YouTubeNavigationAdapter.execute(action, context);
      case 'whatsapp':
        return WhatsAppIntentAdapter.execute(action, context);
      case 'system':
      case 'settings':
        return SettingsAdapter.execute(action, context);
      default:
        return {
          schemaVersion: 1,
          success: false,
          status: 'CAPABILITY_DENIED',
          executionMethod: action.executionMethod,
          evidenceLevel: 'NOT_ATTEMPTED',
          message: `No integration adapter registered for '${action.app}'.`,
          verified: false,
          errorCode: 'UNSUPPORTED_APP',
        };
    }
  }
}
