import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { DeterministicActionParser } from './DeterministicActionParser';
import { DeviceContextTracker } from './DeviceContextTracker';
import { ActionRiskEvaluator } from '../security/ActionRiskEvaluator';
import { LocalActionReasoner } from '../ai/LocalActionReasoner';
import { DeviceTelemetry, type ExecutionPath } from '../ai/DeviceTelemetry';
import { VoiceFeedbackFormatter } from '../voice/VoiceFeedbackFormatter';
import { CompoundActionChainer } from './CompoundActionChainer';
import { ScreenAgentLoop } from './ScreenAgentLoop';
import { NativeScreenPerceptionAdapter } from './NativeScreenPerceptionAdapter';
import type { DeviceActionPayload, DeviceActionResult } from '../../types/deviceAutomation';

export class NativeDeviceAgent {
  private static instance: NativeDeviceAgent;

  public static getInstance(): NativeDeviceAgent {
    if (!NativeDeviceAgent.instance) {
      NativeDeviceAgent.instance = new NativeDeviceAgent();
    }
    return NativeDeviceAgent.instance;
  }
  private contextTracker = DeviceContextTracker.getInstance();
  private telemetry = DeviceTelemetry.getInstance();

  public static isCompoundCommand = CompoundActionChainer.isCompoundCommand;
  public static splitCompoundCommands = CompoundActionChainer.splitCompoundCommands;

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

    // ─── 0. Pending Confirmation requires physical touch, never voice-only ──
    const pendingAction = this.contextTracker.getContext().awaitingConfirmationAction;
    if (pendingAction) {
      const lower = raw.toLowerCase();
      if (lower === 'no' || lower === 'cancel' || lower === 'stop' || lower === 'abort') {
        this.contextTracker.setAwaitingConfirmation(undefined);
        return {
          success: false,
          action: pendingAction.action,
          target: pendingAction.target,
          message: 'Action cancelled.',
        };
      }
      if (lower === 'yes' || lower === 'confirm' || lower === 'proceed' || lower === 'do it' || lower === 'sure') {
        return {
          success: false,
          action: pendingAction.action,
          target: pendingAction.target,
          message: 'Voice-only confirmation is not permitted for sensitive actions. Please tap Confirm on the card.',
        };
      }
    }

    // ─── 1. Multi-Action Command Chaining (Phase 5) ────────────────────────
    if (NativeDeviceAgent.isCompoundCommand(raw)) {
      const subCommands = NativeDeviceAgent.splitCompoundCommands(raw);
      if (subCommands.length > 1) {
        return this.executeChainedCommands(subCommands);
      }
    }

    // ─── 2. Single Action Pipeline ─────────────────────────────────────────
    return this.executeSingleCommand(raw);
  }

  /**
   * Executes a list of chained commands sequentially.
   * Aborts immediately if any step fails.
   */
  private async executeChainedCommands(subCommands: string[]): Promise<DeviceActionResult> {
    const messages: string[] = [];
    let lastResult: DeviceActionResult | null = null;

    for (let i = 0; i < subCommands.length; i++) {
      const sub = subCommands[i];
      const res = await this.executeSingleCommand(sub);
      lastResult = res;

      if (!res.success) {
        return {
          success: false,
          action: res.action,
          target: res.target,
          message: `${res.message} (Stopped chain at step ${i + 1})`,
        };
      }

      messages.push(res.message);

      // Short 250ms debounce between chained actions to let Android UI transition settle
      if (i < subCommands.length - 1) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    return {
      success: true,
      action: lastResult?.action || 'OPEN_APP',
      target: lastResult?.target,
      packageName: lastResult?.packageName,
      verified: true,
      message: messages.join(' Then, '),
    };
  }

  private async executeSingleCommand(raw: string): Promise<DeviceActionResult> {
    const startMs = Date.now();
    let execPath: ExecutionPath = 'deterministic';

    // 1. Fast Deterministic Path (Bypasses LLM, < 15ms)
    let actionPayload = DeterministicActionParser.parse(raw);

    // 2. Local Small LLM Reasoning Fallback
    if (!actionPayload) {
      execPath = 'local_llm';
      const context = this.contextTracker.getContext();
      actionPayload = await LocalActionReasoner.reason(raw, {
        activeApp: context.foregroundAppLabel,
        lastTarget: context.lastTarget,
        candidateApps: context.recentCandidates,
      });
    }

    if (!actionPayload) {
      const screenAdapter = new NativeScreenPerceptionAdapter();
      if (screenAdapter.isAccessibilityAvailable()) {
        const loopResult = await new ScreenAgentLoop().run(raw, screenAdapter);
        return {
          success: loopResult.success,
          action: 'UI_CLICK',
          target: raw,
          verified: loopResult.success,
          message: loopResult.message,
        };
      }
      return {
        success: false,
        action: 'OPEN_APP',
        message: "I didn't understand that device command.",
      };
    }

    // 3. Action Validation & Risk Assessment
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

    // 4. Native Execution Layer
    return this.executeValidatedAction(validated, execPath, startMs);
  }

  private async executeValidatedAction(
    payload: DeviceActionPayload,
    execPath: ExecutionPath = 'deterministic',
    startTimeMs = Date.now()
  ): Promise<DeviceActionResult> {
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

      // Determine precise execution path for telemetry
      let actualPath = execPath;
      if (parsed.method === 'OCR_VISION_FALLBACK') {
        actualPath = 'vision_ocr';
      } else if (payload.action.startsWith('UI_')) {
        actualPath = 'accessibility';
      }

      // Record Telemetry
      const latencyMs = Date.now() - startTimeMs;
      this.telemetry.record(payload.action, actualPath, latencyMs, parsed.success);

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

      // Format feedback concisely for voice mode
      if (parsed.success && !parsed.message) {
        parsed.message = VoiceFeedbackFormatter.formatFeedback('completed');
      }

      // If deterministic UI action failed and Accessibility is active, retry with AI ScreenAgentLoop
      if (!parsed.success && payload.action.startsWith('UI_')) {
        const screenAdapter = new NativeScreenPerceptionAdapter();
        if (screenAdapter.isAccessibilityAvailable()) {
          const goal = [payload.action.replace(/^UI_/, '').toLowerCase(), payload.target]
            .filter(Boolean)
            .join(' ');
          const loopResult = await new ScreenAgentLoop().run(goal, screenAdapter);
          if (loopResult.success) {
            return {
              success: true,
              action: payload.action,
              target: payload.target,
              verified: true,
              message: loopResult.message,
            };
          }
        }
      }

      return parsed;
    } catch (e: unknown) {
      console.error('[NativeDeviceAgent] Execution failed:', e);
      return {
        success: false,
        action: payload.action,
        target: payload.target,
        message: `Execution failed: ${e instanceof Error ? e.message : String(e)}`,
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
