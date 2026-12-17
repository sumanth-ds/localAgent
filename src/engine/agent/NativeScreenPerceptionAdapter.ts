import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import type { ScreenStepProposal } from '../agent/AgentPlanner';
import type { ScreenPerceptionAdapter } from '../agent/ScreenAgentLoop';

/**
 * Bridges ScreenAgentLoop to native ExpoAgentTools Accessibility methods.
 * Automatically reports unavailable on Play builds or when Accessibility is disabled.
 */
export class NativeScreenPerceptionAdapter implements ScreenPerceptionAdapter {
  constructor(
    private readonly confirmationHandler?: (step: ScreenStepProposal) => Promise<boolean>
  ) {}

  isAccessibilityAvailable(): boolean {
    try {
      return Boolean(ExpoAgentTools?.isAccessibilityAvailable?.());
    } catch {
      return false;
    }
  }

  async inspectScreen(): Promise<string> {
    if (!ExpoAgentTools?.inspectUI) {
      return '{"count":0,"nodes":[]}';
    }
    return ExpoAgentTools.inspectUI();
  }

  async executeScreenAction(step: ScreenStepProposal): Promise<{ success: boolean; message: string }> {
    if (!ExpoAgentTools?.executeUIAction) {
      return { success: false, message: 'Native UI action bridge is unavailable.' };
    }
    const raw = await ExpoAgentTools.executeUIAction(
      step.nodeId || 'root',
      step.action,
      JSON.stringify({
        text: step.text,
        direction: step.direction,
        resourceId: step.resourceId,
        targetText: step.targetText,
      })
    );
    try {
      const parsed = JSON.parse(raw) as { success?: boolean; message?: string };
      return {
        success: Boolean(parsed.success),
        message: parsed.message || (parsed.success ? 'Executed UI action.' : 'UI action failed.'),
      };
    } catch {
      return { success: false, message: 'Invalid response from native UI action bridge.' };
    }
  }

  async verifyStateChanged(_beforeTree: string): Promise<boolean> {
    if (!ExpoAgentTools?.verifyUIStateChanged) {
      return false;
    }
    return ExpoAgentTools.verifyUIStateChanged(null, 1000);
  }

  async requestConfirmation(step: ScreenStepProposal): Promise<boolean> {
    if (!this.confirmationHandler) return false;
    return this.confirmationHandler(step);
  }
}
