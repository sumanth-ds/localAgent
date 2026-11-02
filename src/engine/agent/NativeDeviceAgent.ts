import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { DeterministicActionParser } from './DeterministicActionParser';
import { DeviceContextTracker } from './DeviceContextTracker';
import { ActionRiskEvaluator } from '../security/ActionRiskEvaluator';
import { LocalActionReasoner } from '../ai/LocalActionReasoner';
import type { DeviceActionPayload, DeviceActionResult } from '../../types/deviceAutomation';

export class NativeDeviceAgent {
  private static instance: NativeDeviceAgent;
  private contextTracker = DeviceContextTracker.getInstance();

  public static getInstance(): NativeDeviceAgent {
    if (!NativeDeviceAgent.instance) {
      NativeDeviceAgent.instance = new NativeDeviceAgent();
    }
    return NativeDeviceAgent.instance;
  }

  /**
   * Processes an incoming user command (voice or text), resolves intent,
   * performs permission & security validation, executes natively, verifies state,
   * and produces concise response.
   */
  public async processCommand(utterance: string): Promise<DeviceActionResult> {
    const raw = utterance.trim();
    if (!raw) {
      return {
        success: false,
        action: 'OPEN_APP',
        message: 'No command provided.',
      };
    }

    // ─── 0. Check for Pending Confirmation ("Yes, proceed" / "Cancel") ─────
    const pendingAction = this.contextTracker.getContext().awaitingConfirmationAction;
    if (pendingAction) {
      const lower = raw.toLowerCase();
      if (lower === 'yes' || lower === 'confirm' || lower === 'proceed' || lower === 'do it' || lower === 'sure') {
        this.contextTracker.setAwaitingConfirmation(undefined);
        return this.executeValidatedAction(pendingAction);
      } else if (lower === 'no' || lower === 'cancel' || lower === 'stop' || lower === 'abort') {
        this.contextTracker.setAwaitingConfirmation(undefined);
        return {
          success: false,
          action: pendingAction.action,
          target: pendingAction.target,
          message: 'Action cancelled.',
        };
      }
    }

    // ─── 1. Fast Deterministic Path (Bypasses LLM, < 15ms) ──────────────────
    let actionPayload = DeterministicActionParser.parse(raw);

    // ─── 2. Local Small LLM Reasoning Fallback ──────────────────────────────
    if (!actionPayload) {
      const context = this.contextTracker.getContext();
      actionPayload = await LocalActionReasoner.reason(raw, {
        activeApp: context.foregroundAppLabel,
        lastTarget: context.lastTarget,
        candidateApps: context.recentCandidates,
      });
    }

    if (!actionPayload) {
      return {
        success: false,
        action: 'OPEN_APP',
        message: "I didn't understand that device command.",
      };
    }

    // ─── 3. Action Validation & Risk Assessment ─────────────────────────────
    const validated = ActionRiskEvaluator.validateAndSanitize(actionPayload);
    if (!validated) {
      return {
        success: false,
        action: actionPayload.action,
        message: 'Invalid or unsupported action parameters.',
      };
    }

    // Gating for High-Risk Actions
    if (validated.requiresConfirmation) {
      this.contextTracker.setAwaitingConfirmation(validated);
      return {
        success: false,
        action: validated.action,
        target: validated.target,
        message: validated.confirmationPrompt || 'This action requires confirmation. Should I proceed?',
      };
    }

    // ─── 4. Native Execution Layer ──────────────────────────────────────────
    return this.executeValidatedAction(validated);
  }

  private async executeValidatedAction(payload: DeviceActionPayload): Promise<DeviceActionResult> {
    if (!ExpoAgentTools || typeof ExpoAgentTools.executeDeviceAction !== 'function') {
      return {
        success: false,
        action: payload.action,
        target: payload.target,
        message: 'Native device automation module is unavailable.',
      };
    }

    try {
      const paramsJson = JSON.stringify(payload.parameters || {});
      const rawRes = await ExpoAgentTools.executeDeviceAction(
        payload.action,
        payload.target || null,
        paramsJson
      );

      const parsed: DeviceActionResult = typeof rawRes === 'string' ? JSON.parse(rawRes) : rawRes;

      // Update Context Memory
      if (parsed.success) {
        if (parsed.packageName) {
          this.contextTracker.setForegroundApp(parsed.packageName, parsed.target || payload.target || '');
        }
        if (payload.target) {
          this.contextTracker.updateContext({
            lastTarget: payload.target,
            lastAction: payload.action,
          });
        }
      }

      // Store candidates if disambiguation was needed
      if (parsed.needsDisambiguation && parsed.candidates) {
        this.contextTracker.setCandidates(parsed.candidates);
      }

      return parsed;
    } catch (e: any) {
      console.error('[NativeDeviceAgent] Execution failed:', e);
      return {
        success: false,
        action: payload.action,
        target: payload.target,
        message: `Execution failed: ${e.message}`,
      };
    }
  }

  public getContext() {
    return this.contextTracker.getContext();
  }

  public clear() {
    this.contextTracker.clear();
  }
}
