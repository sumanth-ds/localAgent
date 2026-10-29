import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';

/**
 * Intelligent Mock Simulation Runtime for Expo Go v58.0.5 client.
 * Allows designers and developers to test full offline voice interactions,
 * tool calling (alarms, notes, battery, torch), memory queries, and streaming markdown
 * without requiring custom C++ NDK builds.
 */
export class MockSimulationRuntime implements IModelRuntime {
  private ready = true;
  private isCancelled = false;

  async initialize(): Promise<boolean> {
    this.ready = true;
    return true;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    this.isCancelled = false;
    const lower = prompt.toLowerCase();

    let fullResponse = '';

    // Check for Tool Calling Intents
    if (lower.includes('alarm') || lower.includes('wake me up')) {
      const match = lower.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)?/);
      let hour = 7;
      let minute = 0;
      if (match) {
        hour = parseInt(match[1], 10);
        minute = match[2] ? parseInt(match[2], 10) : 0;
        if (match[3] === 'pm' && hour < 12) hour += 12;
      }
      fullResponse = `{"tool": "set_alarm", "params": {"hour": ${hour}, "minutes": ${minute}, "label": "Voice Alarm"}}`;
    } else if (lower.includes('battery')) {
      fullResponse = `{"tool": "get_battery", "params": {}}`;
    } else if (lower.includes('torch') || lower.includes('flashlight')) {
      const enable = !lower.includes('off');
      fullResponse = `{"tool": "toggle_torch", "params": {"enabled": ${enable}}}`;
    } else if (lower.includes('remember that') || lower.includes('remember:')) {
      const fact = prompt.replace(/.*remember (that\s*)?/i, '').trim();
      fullResponse = `{"tool": "save_memory", "params": {"fact": "${fact}", "category": "personal_fact"}}`;
    } else if (lower.includes('gate code') || lower.includes('access code')) {
      fullResponse = "Your gate access code is **4821** according to your personal memory vault.";
    } else if (lower.includes('note') && (lower.includes('create') || lower.includes('take') || lower.includes('save'))) {
      fullResponse = `{"tool": "create_note", "params": {"title": "Field Note", "content": "Check equipment maintenance status."}}`;
    } else if (lower.includes('who are you') || lower.includes('what are you')) {
      fullResponse = "I am your **Local Private AI Voice Agent**, running on-device with zero telemetry and full offline capability.";
    } else {
      fullResponse = `I received your offline query: "${prompt.slice(0, 40)}...". I am processing this locally with 0 bytes transmitted off your device.`;
    }

    // Stream tokens with realistic latency
    const words = fullResponse.split(' ');
    let accumulated = '';

    for (let i = 0; i < words.length; i++) {
      if (this.isCancelled) break;
      const chunk = (i === 0 ? '' : ' ') + words[i];
      accumulated += chunk;
      if (options.onToken) {
        options.onToken(chunk);
      }
      await new Promise((r) => setTimeout(r, 35));
    }

    if (options.onComplete) {
      options.onComplete(accumulated);
    }

    return accumulated;
  }

  cancel(): void {
    this.isCancelled = true;
  }

  isReady(): boolean {
    return this.ready;
  }

  getRuntimeName(): string {
    return 'Expo Go v58.0.5 Simulation Engine (Mock)';
  }
}
