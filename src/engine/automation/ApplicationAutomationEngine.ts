import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import type { AgentAction } from '../agent/contracts/AgentAction';
import type { ExecutionContext } from '../agent/contracts/ExecutionContext';
import type { CapabilityDecision, ExecutionResult } from '../agent/contracts/ExecutionResult';
import type { ObservedUIItem } from '../agent/contracts/TaskContext';
import { AppCapabilityRegistry } from '../agent/AppCapabilityRegistry';
import { CapabilityResolver } from '../agent/capabilities/CapabilityResolver';
import { GmailIntentAdapter } from '../../integrations/gmail/GmailIntentAdapter';
import { YouTubeNavigationAdapter } from '../../integrations/youtube/YouTubeNavigationAdapter';
import { WhatsAppIntentAdapter } from '../../integrations/whatsapp/WhatsAppIntentAdapter';
import { SettingsAdapter } from '../../integrations/settings/SettingsAdapter';
import type { AppCapability } from '../../types/agentControl';
import { ScreenAgentLoop } from '../agent/ScreenAgentLoop';
import { NativeScreenPerceptionAdapter } from '../agent/NativeScreenPerceptionAdapter';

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
      case 'chrome':
      case 'browser':
        return this.executeNativeAppAction(action);
      case 'system':
      case 'settings':
        if (['BACK', 'GO_BACK', 'UI_SCROLL', 'SCROLL', 'SWITCH_APP'].includes(action.operation.toUpperCase())) {
          return this.executeNativeAppAction(action);
        }
        return SettingsAdapter.execute(action, context);
      default: {
        const op = action.operation.toUpperCase();
        if (['OPEN_APP', 'LAUNCH_APP', 'SWITCH_APP', 'BACK', 'GO_BACK', 'UI_SCROLL', 'SCROLL'].includes(op)) {
          return this.executeNativeAppAction(action);
        }
        const screenAdapter = new NativeScreenPerceptionAdapter();
        if (screenAdapter.isAccessibilityAvailable()) {
          const targetDesc = action.target || (action.parameters?.query as string | undefined) || '';
          const goal = [action.operation, action.app, targetDesc].filter(Boolean).join(' ');
          const loopResult = await new ScreenAgentLoop().run(goal, screenAdapter);
          return {
            schemaVersion: 1,
            success: loopResult.success,
            status: loopResult.success ? 'SUCCESS' : 'FAILED',
            executionMethod: 'ACCESSIBILITY',
            evidenceLevel: loopResult.success ? 'VERIFIED_COMPLETED' : 'NOT_ATTEMPTED',
            message: loopResult.message,
            verified: loopResult.success,
            data: { ...loopResult },
          };
        }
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

  private async executeNativeAppAction(action: AgentAction): Promise<ExecutionResult> {
    if (!ExpoAgentTools) {
      return {
        schemaVersion: 1,
        success: false,
        status: 'FAILED',
        executionMethod: action.executionMethod,
        evidenceLevel: 'NOT_ATTEMPTED',
        message: 'Native agent tools module is unavailable.',
        verified: false,
        errorCode: 'NATIVE_MODULE_UNAVAILABLE',
      };
    }
    const op = action.operation.toUpperCase();
    const nativeAction = op === 'GO_BACK' ? 'BACK' : op === 'SCROLL' ? 'UI_SCROLL' : op;
    const raw = await ExpoAgentTools.executeDeviceAction(
      nativeAction,
      action.target ?? action.app,
      JSON.stringify(action.parameters ?? {})
    );
    const parsed = JSON.parse(raw) as {
      success?: boolean;
      verified?: boolean;
      evidenceLevel?: ExecutionResult['evidenceLevel'];
      message?: string;
      blockedByPolicy?: boolean;
      packageName?: string;
    };
    if (parsed.blockedByPolicy) {
      return {
        schemaVersion: 1,
        success: false,
        status: 'CAPABILITY_DENIED',
        executionMethod: action.executionMethod,
        evidenceLevel: 'NOT_ATTEMPTED',
        message: parsed.message || 'Blocked by distribution profile policy.',
        verified: false,
        errorCode: 'CAPABILITY_DENIED',
      };
    }
    return {
      schemaVersion: 1,
      success: Boolean(parsed.success),
      status: parsed.success ? 'SUCCESS' : 'FAILED',
      executionMethod: action.executionMethod,
      evidenceLevel: parsed.evidenceLevel ?? (parsed.verified ? 'VERIFIED_COMPLETED' : 'HANDED_OFF'),
      message: parsed.message || (parsed.success ? 'Action completed.' : 'Action failed.'),
      verified: Boolean(parsed.verified),
      data: parsed.packageName ? { packageName: parsed.packageName } : undefined,
    };
  }

  async observeScreenList(maxItems = 10): Promise<{
    foregroundPackage: string;
    items: ObservedUIItem[];
    blockedByPolicy?: boolean;
  }> {
    if (!ExpoAgentTools) {
      return { foregroundPackage: '', items: [] };
    }
    try {
      const raw = await ExpoAgentTools.executeDeviceAction(
        'EXTRACT_UI_LIST',
        '',
        JSON.stringify({ maxItems })
      );
      const parsed = JSON.parse(raw) as {
        foregroundPackage?: string;
        items?: Array<{
          index: number;
          title: string;
          nodeId: string;
          resourceId?: string;
          bounds?: { left: number; top: number; right: number; bottom: number };
          isClickable?: boolean;
        }>;
        blockedByPolicy?: boolean;
      };
      if (parsed.blockedByPolicy) {
        return { foregroundPackage: '', items: [], blockedByPolicy: true };
      }
      const now = Date.now();
      const items: ObservedUIItem[] = (parsed.items ?? []).map((it) => ({
        index: it.index,
        title: it.title,
        nodeId: it.nodeId,
        resourceId: it.resourceId,
        bounds: it.bounds,
        isClickable: Boolean(it.isClickable),
        observedAt: now,
      }));
      return {
        foregroundPackage: parsed.foregroundPackage ?? '',
        items,
      };
    } catch {
      return { foregroundPackage: '', items: [] };
    }
  }
}
