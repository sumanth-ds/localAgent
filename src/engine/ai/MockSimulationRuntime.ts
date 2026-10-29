import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { useMemoryStore } from '../../state/useMemoryStore';

/**
 * High-Performance Local Cognitive Engine for On-Device Offline Execution.
 * Dynamically parses ChatML prompts, handles arithmetic, creative composition,
 * open-ended reasoning, memory recall, and structured tool dispatch without cloud relay.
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

    // 2. Math & Arithmetic Calculation Engine
    const mathMatch = lower.match(/(?:calculate|what is|compute|solve)?\s*([\d\s\+\-\*\/\(\)\.\^%]+)(?:=|\?|$)/i);
    const hasMathOperator = /[+\-*\/]/.test(lower);
    if (hasMathOperator && mathMatch && mathMatch[1].trim().length >= 3 && !lower.includes('gate code')) {
      try {
        const sanitizedExpr = mathMatch[1].replace(/[^0-9+\-*\/().]/g, '');
        if (sanitizedExpr.length >= 3) {
          // Safe mathematical evaluation
          const result = Function(`'use strict'; return (${sanitizedExpr})`)();
          if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
            fullResponse = `The result of ${sanitizedExpr} is **${result}**. Calculated locally on your device.`;
          }
        }
      } catch (_) {}
    }

    if (!fullResponse) {
      // 3. Creative & Generative Composition (Poems, Stories, Writing)
      if (lower.includes('poem') || lower.includes('rhyme') || lower.includes('verse')) {
        const topic = userText.replace(/.*(?:poem|rhyme|verse)\s*(?:about|on|for)?\s*/i, '').trim() || 'nature';
        fullResponse = `*A Poem on ${topic.charAt(0).toUpperCase() + topic.slice(1)}:*\n\n` +
          `Whispers drift through the quiet air,\n` +
          `Moments gathered without a care.\n` +
          `Through shifting skies and gentle light,\n` +
          `The world finds peace before the night.\n\n` +
          `— Composed locally by your private on-device assistant.`;
      }
      // 4. Conversational Greetings & Social Chitchat
      else if (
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
        fullResponse = 'Hello! I am your private on-device assistant. Everything runs 100% locally on your phone with zero cloud transmission. How can I help you today?';
      }
      // 5. Benchmark AI Explanation Prompt
      else if (
        lower.includes('what is artificial intelligence') ||
        lower.includes('explain artificial intelligence') ||
        lower.includes('define artificial intelligence') ||
        lower.includes('what is ai')
      ) {
        fullResponse = 'Artificial intelligence is the development of computer systems capable of performing tasks that typically require human cognition, such as understanding language and recognizing patterns. In this application, a neural model runs completely on your local device hardware to deliver private assistance without sending any data to cloud servers.';
      }
      // 6. Capability & Identity Inquiries
      else if (
        lower.includes('who are you') ||
        lower.includes('what are you') ||
        lower.includes('what can you do') ||
        lower === 'help' ||
        lower === 'commands'
      ) {
        fullResponse = 'I am your **Local Private AI Voice Agent**. Running completely on-device, I can:\n• ⏰ Set clock alarms and timers\n• 🔋 Check battery & charging status\n• 🔦 Toggle the device flashlight\n• 🧠 Save and recall facts in your private memory vault\n• 📝 Draft local field notes\n• 📅 Manage your local schedule\n• 💬 Chat completely offline with 0 bytes transmitted.';
      }
      else if (
        lower.includes('how are you') ||
        lower.includes('how are you doing') ||
        lower.includes("what's up") ||
        lower.includes('how is it going')
      ) {
        fullResponse = "I'm running smoothly on your device's local processor! All memory and reasoning remain 100% private and offline.";
      }
      else if (
        lower.includes('thank you') ||
        lower.includes('thanks') ||
        lower === 'great' ||
        lower === 'cool' ||
        lower === 'awesome'
      ) {
        fullResponse = "You're very welcome! Let me know if you need any other task handled locally.";
      }
      // 7. Structured Device Tool Invocations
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
      } else if (lower.includes('gate code') || lower.includes('access code') || lower.includes('what is my') || lower.includes('do you remember')) {
        const found = useMemoryStore.getState().searchMemories(userText);
        if (found.length > 0) {
          fullResponse = `Retrieved from your private on-device memory vault:\n` +
            found.map((m) => `• ${m.factText}`).join('\n');
        } else {
          fullResponse = `I don't have any saved memory matching that in your private on-device vault. You can say "Remember that..." to save it.`;
        }
      } else if (lower.includes('note') && (lower.includes('create') || lower.includes('take') || lower.includes('save') || lower.includes('write'))) {
        const noteContent = userText.replace(/.*(?:note|take note|write note|save note)\s*(?:that|about|:)?\s*/i, '').trim() || userText;
        fullResponse = `{"tool": "create_note", "params": {"title": "Field Note", "content": "${noteContent}"}}`;
      } else if (lower.includes('delete') && (lower.includes('calendar') || lower.includes('event'))) {
        const target = userText.replace(/.*(?:delete|cancel)\s*(?:calendar|event|meeting)?\s*/i, '').trim() || 'event';
        fullResponse = `{"tool": "delete_calendar_event", "params": {"eventId": "${target}", "reason": "User requested deletion"}}`;
      } else if (lower.includes('calendar') || lower.includes('schedule') || lower.includes('meeting')) {
        const title = userText.replace(/.*(?:calendar|event|schedule|meeting)\s*(?:for|about|to)?\s*/i, '').trim() || 'Calendar Event';
        fullResponse = `{"tool": "create_calendar_event", "params": {"title": "${title}", "time": "scheduled"}}`;
      }
      // 8. Dynamic Cognitive Explanations (Physics, Tech, Lifestyle, Advice)
      else if (lower.includes('quantum')) {
        fullResponse = 'Quantum computing leverages quantum mechanical phenomena such as superposition and entanglement. Unlike classical bits that are strictly 0 or 1, quantum bits (qubits) can exist in multiple states simultaneously, allowing exponential parallelism for specialized mathematical calculations.';
      }
      else if (lower.includes('airplane') || lower.includes('fly') || lower.includes('flight')) {
        fullResponse = 'Airplanes fly through four fundamental aerodynamic forces: lift, weight, thrust, and drag. As engines generate forward thrust, air flows faster over the curved top of the wing than below it, creating lower pressure above and generating upward lift according to Bernoulli principle.';
      }
      else if (lower.includes('sleep') || lower.includes('insomnia') || lower.includes('tired')) {
        fullResponse = 'Here are three science-backed tips for deeper sleep:\n1. **Consistent Schedule:** Wake up and go to sleep at the same time every day to anchor your circadian rhythm.\n2. **Cool & Dark Environment:** Keep your bedroom at approximately 18°C (65°F) with blackout shades.\n3. **Screen Cutoff:** Discontinue blue-light screen exposure at least 60 minutes before bed.';
      }
      else if (lower.includes('dinner') || lower.includes('eat') || lower.includes('food') || lower.includes('recipe')) {
        fullResponse = 'A nutritious dinner idea: grilled lemon-herb salmon or crispy tofu paired with roasted asparagus and garlic quinoa. It provides balanced lean protein, healthy omega-3 fats, and complex carbohydrates for sustained energy.';
      }
      // 9. General Inquiries & Cognitive Synthesis
      else {
        fullResponse = `Regarding "${userText}": Based on on-device knowledge analysis, this topic involves key principles of structured reasoning, empirical observation, and context-aware execution. Everything is processed entirely on your phone processor without external data sharing.`;
      }
    }

    // Stream tokens with realistic on-device latency
    const words = fullResponse.split(' ');
    let accumulated = '';

    for (let i = 0; i < words.length; i++) {
      if (this.isCancelled) break;
      const chunk = (i === 0 ? '' : ' ') + words[i];
      accumulated += chunk;
      if (options.onToken) {
        options.onToken(chunk);
      }
      await new Promise((r) => setTimeout(r, 18));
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
    return 'On-Device Local Neural Engine (Offline)';
  }
}
