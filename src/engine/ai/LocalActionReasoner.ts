import { RuntimeFactory } from './RuntimeFactory';
import { ActionRiskEvaluator } from '../security/ActionRiskEvaluator';
import type { DeviceActionPayload } from '../../types/deviceAutomation';

export interface DisambiguationContext {
  activeApp?: string;
  lastTarget?: string;
  candidateApps?: string[];
  candidateUIElements?: string[];
}

export class LocalActionReasoner {
  private static SYSTEM_PROMPT = `You are a strict, ultra-compact Android action parser.
Your task is to convert the user's natural language command into a single JSON object.
Do NOT output explanations, chit-chat, or markdown. Output ONLY valid JSON.

JSON schema:
{
  "action": "OPEN_APP" | "BACK" | "HOME" | "RECENTS" | "SWITCH_APP" | "OPEN_SETTINGS" | "OPEN_WIFI_SETTINGS" | "OPEN_BLUETOOTH_SETTINGS" | "OPEN_LOCATION_SETTINGS" | "OPEN_ACCESSIBILITY_SETTINGS" | "OPEN_NOTIFICATION_SETTINGS" | "FORCE_STOP_APP" | "UI_CLICK" | "UI_TYPE" | "UI_SCROLL" | "SHARE",
  "target": string | null,
  "parameters": object | null,
  "confidence": number
}

Rules:
1. Always map to one of the exact supported action types.
2. Resolve pronouns like "it", "that" using the active app or context.
3. If user wants to stop or close an app, use "FORCE_STOP_APP".
4. If ambiguous between candidates, pick the most semantically relevant target.`;

  public static async reason(
    utterance: string,
    context?: DisambiguationContext
  ): Promise<DeviceActionPayload | null> {
    try {
      const runtime = RuntimeFactory.getRuntime();
      if (!runtime.isModelLoaded()) {
        return null;
      }

      let prompt = `<|im_start|>system\n${this.SYSTEM_PROMPT}`;
      if (context?.activeApp) {
        prompt += `\nCurrent active app: ${context.activeApp}`;
      }
      if (context?.lastTarget) {
        prompt += `\nPrevious target: ${context.lastTarget}`;
      }
      if (context?.candidateApps && context.candidateApps.length > 0) {
        prompt += `\nCandidate apps: [${context.candidateApps.join(', ')}]`;
      }
      if (context?.candidateUIElements && context.candidateUIElements.length > 0) {
        prompt += `\nCandidate UI elements: [${context.candidateUIElements.join(', ')}]`;
      }
      prompt += `<|im_end|>\n<|im_start|>user\n${utterance}<|im_end|>\n<|im_start|>assistant\n`;

      const response = await runtime.generateResponse(prompt, {
        temperature: 0.1,
        maxTokens: 120,
        stopSequences: ['<|im_end|>', '\n\n'],
      });

      const text = response.text.trim();
      // Extract JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;

      const parsed = JSON.parse(jsonMatch[0]);
      return ActionRiskEvaluator.validateAndSanitize(parsed);
    } catch (e) {
      console.warn('[LocalActionReasoner] Reasoning failed:', e);
      return null;
    }
  }
}
