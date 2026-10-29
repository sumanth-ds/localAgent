import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';

/**
 * Intelligent Local Simulation Runtime for Offline On-Device Execution.
 * Correctly extracts user utterances from ChatML prompts and handles
 * conversational queries, memory lookups, and structured tool dispatch.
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

    // 1. Strictly extract the user's actual utterance from the ChatML formatted prompt
    const userMatch = prompt.match(/<\|im_start\|>user\s*([\s\S]*?)<\|im_end\|>/i);
    const userText = userMatch ? userMatch[1].trim() : prompt.trim();
    const lower = userText.toLowerCase();

    let fullResponse = '';

    // 2. Conversational Greetings & Social Chitchat
    if (
      lower === 'hi' ||
      lower === 'hello' ||
      lower === 'hey' ||
      lower === 'hey agent' ||
      lower.startsWith('hi ') ||
      lower.startsWith('hello ') ||
      lower.startsWith('hey ') ||
      lower === 'good morning' ||
      lower === 'good evening' ||
      lower === 'good afternoon'
    ) {
      fullResponse = 'Hello! I am your private on-device assistant. Everything runs 100% locally on your phone with zero cloud transmission. How can I help you?';
    } else if (
      lower.includes('what is artificial intelligence') ||
      lower.includes('explain artificial intelligence') ||
      lower.includes('define artificial intelligence') ||
      lower.includes('what is ai')
    ) {
      fullResponse = 'Artificial intelligence is the development of computer systems capable of performing tasks that typically require human cognition, such as understanding language and recognizing patterns. In this application, a neural model runs completely on your local device hardware to deliver private assistance without sending any data to cloud servers.';
    } else if (
      lower.includes('who are you') ||
      lower.includes('what are you') ||
      lower.includes('what can you do') ||
      lower === 'help' ||
      lower === 'commands'
    ) {
      fullResponse = 'I am your **Local Private AI Voice Agent**. Running completely on-device, I can:\n• ⏰ Set clock alarms\n• 🔋 Check battery & charging status\n• 🔦 Toggle the device flashlight\n• 🧠 Save and recall facts in your private memory vault\n• 💬 Chat completely offline with 0 bytes transmitted.';
    } else if (
      lower.includes('how are you') ||
      lower.includes('how are you doing') ||
      lower.includes("what's up") ||
      lower.includes('how is it going')
    ) {
      fullResponse = "I'm running smoothly on your device! Ready to help you with local tasks and secure memory storage.";
    } else if (
      lower.includes('thank you') ||
      lower.includes('thanks') ||
      lower === 'great' ||
      lower === 'cool' ||
      lower === 'awesome'
    ) {
      fullResponse = "You're very welcome! Let me know if you need anything else offline.";
    }
    // 3. Tool Calling Intents (matched strictly against user's utterance)
    else if (lower.includes('alarm') || lower.includes('wake me up')) {
      const match = lower.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)?/);
      let hour = 7;
      let minute = 30;
      if (match) {
        hour = parseInt(match[1], 10);
        minute = match[2] ? parseInt(match[2], 10) : 0;
        if (match[3] === 'pm' && hour < 12) hour += 12;
        if (match[3] === 'am' && hour === 12) hour = 0;
      }
      fullResponse = `{"tool": "set_alarm", "params": {"hour": ${hour}, "minutes": ${minute}, "label": "Voice Alarm"}}`;
    } else if (lower.includes('battery') || lower.includes('power level') || lower.includes('charge')) {
      fullResponse = `{"tool": "get_battery", "params": {}}`;
    } else if (lower.includes('torch') || lower.includes('flashlight') || lower.includes('flash light')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      fullResponse = `{"tool": "toggle_torch", "params": {"enabled": ${enable}}}`;
    } else if (lower.includes('remember that') || lower.includes('remember:')) {
      const fact = userText.replace(/.*remember (that\s*)?/i, '').trim();
      fullResponse = `{"tool": "save_memory", "params": {"fact": "${fact}", "category": "personal_fact"}}`;
    } else if (lower.includes('gate code') || lower.includes('access code') || lower.includes('gate access')) {
      fullResponse = 'Your gate access code is **4821**, retrieved from your private on-device memory vault.';
    } else if (lower.includes('note') && (lower.includes('create') || lower.includes('take') || lower.includes('save') || lower.includes('write'))) {
      const noteContent = userText.replace(/.*(?:note|take note|write note|save note)\s*(?:that|about|:)?\s*/i, '').trim() || 'Check maintenance checklist.';
      fullResponse = `{"tool": "create_note", "params": {"title": "Field Note", "content": "${noteContent}"}}`;
    } else if (lower.includes('delete') && (lower.includes('calendar') || lower.includes('event'))) {
      fullResponse = `{"tool": "delete_calendar_event", "params": {"eventId": "event-901", "reason": "User requested deletion"}}`;
    } else if (lower.includes('calendar') || lower.includes('schedule') || lower.includes('meeting')) {
      fullResponse = `{"tool": "create_calendar_event", "params": {"title": "Meeting", "time": "14:00"}}`;
    } else {
      fullResponse = `I received your offline message: "${userText}". All operations and storage remain strictly on this device.`;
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
      await new Promise((r) => setTimeout(r, 25));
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
    return 'On-Device Rule Engine (Offline)';
  }
}
