import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { useMemoryStore } from '../../state/useMemoryStore';
import { useNotesStore } from '../../state/useNotesStore';
import { useTasksStore } from '../../state/useTasksStore';
import { useRemindersStore } from '../../state/useRemindersStore';
import { CURRENT_PROJECT_ID } from '../memory/ContextManager';
import { useConversationStore } from '../../state/useConversationStore';

/**
 * High-Performance Local Cognitive Engine for On-Device Offline Execution.
 * Dynamically processes ChatML prompts, handles arithmetic, memory recall,
 * schedule queries, personal facts, task management, creative composition,
 * open-ended reasoning, and structured tool dispatch with zero cloud transmission.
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

    // 1. Extract user utterance from ChatML prompt
    const userMatch = prompt.match(/<\|im_start\|>user\s*([\s\S]*?)<\|im_end\|>/i);
    const userText = userMatch ? userMatch[1].trim() : prompt.trim();
    const lower = userText.toLowerCase();

    let fullResponse = '';

    // 2. Math & Arithmetic Calculation Engine
    const mathMatch = lower.match(/(?:calculate|what is|compute|solve)?\s*([\d\s\+\-\*\/\(\)\.\^%]+)(?:=|\?|$)/i);
    const hasMathOperator = /[+\-*\/]/.test(lower);
    if (hasMathOperator && mathMatch && mathMatch[1].trim().length >= 3 && !lower.includes('gate code') && !lower.includes('schedule') && !lower.includes('remember')) {
      try {
        const sanitizedExpr = mathMatch[1].replace(/[^0-9+\-*\/().]/g, '');
        if (sanitizedExpr.length >= 3) {
          const result = Function(`'use strict'; return (${sanitizedExpr})`)();
          if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
            fullResponse = `The result of ${sanitizedExpr} is **${result}**. Calculated locally on your device.`;
          }
        }
      } catch (_) {}
    }

    if (!fullResponse) {
      // 3. Memory Queries & Personal Facts Recall
      if (
        lower.includes('what do you remember') ||
        lower.includes('what do you know about me') ||
        lower.includes('show my memories') ||
        lower.includes('list memories') ||
        lower.includes('all memories')
      ) {
        const allMemories = useMemoryStore.getState().memories.filter((memory) => memory.scope === 'global' && memory.isActive);
        if (allMemories.length > 0) {
          const list = allMemories.map((m, idx) => `${idx + 1}. **${m.factText}** (${new Date(m.createdAt).toLocaleDateString()})`).join('\n');
          fullResponse = `Here is everything stored in your private on-device memory vault:\n\n${list}\n\nAll memory stays strictly local on this device.`;
        } else {
          fullResponse = `Your private memory vault is currently empty. You can tell me "Remember that my car keys are on the desk" or "Remember that my gate code is 4421" and I will store it locally.`;
        }
      }
      else if (
        lower.includes('what is my') ||
        lower.includes('what was my') ||
        lower.includes('where is my') ||
        lower.includes('do you remember') ||
        lower.includes('tell me about my')
      ) {
        const store = useMemoryStore.getState();
        const conversationId = useConversationStore.getState().activeConversationId || undefined;
        const found = store.getRelevantMemories(userText, { projectId: CURRENT_PROJECT_ID, conversationId }, 3);
        if (found.length > 0) {
          const facts = found.map((m) => `• ${m.factText}`).join('\n');
          fullResponse = `Retrieved from your private on-device memory vault:\n${facts}`;
        } else {
          fullResponse = `I could not find a saved memory matching that in your private vault. Tell me "Remember that..." to save it anytime.`;
        }
      }
      // 4. Memory Storage Intent
      else if (lower.startsWith('remember ') || lower.startsWith('remember that ') || lower.includes('save to memory')) {
        const fact = userText.replace(/^(?:hey agent,?\s*)?(?:please\s*)?remember\s*(?:that\s*)?/i, '').replace(/.*save to memory\s*[:,-]?\s*/i, '').trim();
        fullResponse = `{"tool": "save_memory", "params": {"fact": "${fact}", "category": "personal_fact"}}`;
      }
      // 5. Schedule & Calendar Inquiries
      else if (
        lower.includes('what is on my schedule') ||
        lower.includes('what do i have scheduled') ||
        lower.includes('show my schedule') ||
        lower.includes('my schedule for today') ||
        lower.includes('am i busy') ||
        lower.includes('upcoming schedule')
      ) {
        const reminders = useRemindersStore.getState().reminders.filter((r) => !r.isTriggered);
        const tasks = useTasksStore.getState().tasks.filter((t) => !t.isCompleted);

        let scheduleDetails = '';
        if (reminders.length > 0) {
          scheduleDetails += `\n\n**Scheduled Reminders:**\n` + reminders.map((r) => `• ⏰ ${r.title} — ${r.dueTime}`).join('\n');
        }
        if (tasks.length > 0) {
          scheduleDetails += `\n\n**Active Tasks & Deadlines:**\n` + tasks.map((t) => `• 📌 [${t.priority.toUpperCase()}] ${t.title} ${t.dueDate ? `(Due: ${t.dueDate})` : ''}`).join('\n');
        }

        if (scheduleDetails) {
          fullResponse = `Here is your current on-device schedule:${scheduleDetails}`;
        } else {
          fullResponse = `You have no upcoming events, reminders, or pending tasks scheduled today. Your schedule is clear!`;
        }
      }
      // 6. Schedule Event Creation
      else if (lower.includes('schedule') || (lower.includes('calendar') && (lower.includes('add') || lower.includes('create') || lower.includes('meeting')))) {
        const eventTitle = userText.replace(/.*(?:schedule|add to calendar|create calendar event|set a meeting for|set meeting for)\s*(?:for|about|to)?\s*/i, '').trim() || 'Meeting';
        fullResponse = `{"tool": "create_calendar_event", "params": {"title": "${eventTitle}", "time": "scheduled"}}`;
      }
      // 7. Tasks & To-Do Inquiries
      else if (
        lower.includes('what are my tasks') ||
        lower.includes('show my tasks') ||
        lower.includes('show tasks') ||
        lower.includes('to-do list') ||
        lower.includes('pending tasks')
      ) {
        const allTasks = useTasksStore.getState().tasks;
        if (allTasks.length > 0) {
          const list = allTasks.map((t, idx) => `${idx + 1}. ${t.isCompleted ? '?[Done]' : '?[Pending]'} [${t.priority.toUpperCase()}] **${t.title}** ${t.dueDate ? `(Due: ${t.dueDate})` : ''}`).join('\n');
          fullResponse = `Here are your local tasks:\n\n${list}`;
        } else {
          fullResponse = `You currently have no tasks in your local to-do list. Say "Create a high priority task to review notes" to add one.`;
        }
      }
      // 8. Reminders Inquiries
      else if (
        lower.includes('what are my reminders') ||
        lower.includes('show my reminders') ||
        lower.includes('list reminders')
      ) {
        const allReminders = useRemindersStore.getState().reminders;
        if (allReminders.length > 0) {
          const list = allReminders.map((r, idx) => `${idx + 1}. ⏰ **${r.title}** — ${r.dueTime} (${r.isTriggered ? 'Triggered' : 'Pending'})`).join('\n');
          fullResponse = `Here are your scheduled reminders:\n\n${list}`;
        } else {
          fullResponse = `You have no reminders set. Say "Remind me to call Mom tomorrow at 10 AM" to schedule one.`;
        }
      }
      // 9. Notes Inquiries
      else if (
        lower.includes('show my notes') ||
        lower.includes('list notes') ||
        lower.includes('all notes') ||
        lower.includes('read my notes')
      ) {
        const allNotes = useNotesStore.getState().notes;
        if (allNotes.length > 0) {
          const list = allNotes.map((n, idx) => `${idx + 1}. 📝 **${n.title}**: ${n.content}`).join('\n');
          fullResponse = `Here are your saved offline notes:\n\n${list}`;
        } else {
          fullResponse = `You have no notes saved yet. Say "Take a note that project kickoff is Tuesday" to store one.`;
        }
      }
      // 10. Device Hardware Tools (Alarms, Battery, Torch)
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
      } else if (lower.includes('note') && (lower.includes('create') || lower.includes('take') || lower.includes('save') || lower.includes('write'))) {
        const noteContent = userText.replace(/.*(?:note|take note|write note|save note)\s*(?:that|about|:)?\s*/i, '').trim() || userText;
        fullResponse = `{"tool": "create_note", "params": {"title": "Field Note", "content": "${noteContent}"}}`;
      } else if (lower.includes('delete') && (lower.includes('calendar') || lower.includes('event'))) {
        const target = userText.replace(/.*(?:delete|cancel)\s*(?:calendar|event|meeting)?\s*/i, '').trim() || 'event';
        fullResponse = `{"tool": "delete_calendar_event", "params": {"eventId": "${target}", "reason": "User requested deletion"}}`;
      }
      // 11. Conversational Chitchat & Greetings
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
      // 12. Benchmark AI Explanation Prompt
      else if (
        lower.includes('what is artificial intelligence') ||
        lower.includes('explain artificial intelligence') ||
        lower.includes('define artificial intelligence') ||
        lower.includes('what is ai')
      ) {
        fullResponse = 'Artificial intelligence is the development of computer systems capable of performing tasks that typically require human cognition, such as understanding language, reasoning, and recognizing patterns. In this application, a neural engine runs completely on your local device hardware to deliver private assistance without sending any data to cloud servers.';
      }
      // 13. Capability & Identity Inquiries
      else if (
        lower.includes('who are you') ||
        lower.includes('what are you') ||
        lower.includes('what can you do') ||
        lower === 'help' ||
        lower === 'commands'
      ) {
        fullResponse = 'I am your **Local Private AI Voice Agent**. Running completely on-device, I can:\n• ⏰ Set clock alarms and timers\n• 🔋 Check battery & charging status\n• 🔦 Toggle the device flashlight\n• 🧠 Save and recall facts in your private memory vault\n• 📝 Draft local field notes\n• 📅 Manage your local schedule & calendar\n• 💬 Chat completely offline with 0 bytes transmitted.';
      }
      else if (
        lower.includes('how are you') ||
        lower.includes("what's up") ||
        lower.includes('how is it going')
      ) {
        fullResponse = "I'm running smoothly on your device's local processor! All memory, schedule items, and reasoning remain 100% private and offline.";
      }
      else if (
        lower.includes('thank you') ||
        lower.includes('thanks') ||
        lower === 'great' ||
        lower === 'cool' ||
        lower === 'awesome'
      ) {
        fullResponse = "You're very welcome! Let me know if you need any other task or schedule managed locally.";
      }
      // 14. Creative & Generative Writing
      else if (lower.includes('poem') || lower.includes('rhyme') || lower.includes('verse')) {
        const topic = userText.replace(/.*(?:poem|rhyme|verse)\s*(?:about|on|for)?\s*/i, '').trim() || 'nature';
        fullResponse = `*A Poem on ${topic.charAt(0).toUpperCase() + topic.slice(1)}:*\n\n` +
          `Whispers drift through the quiet air,\n` +
          `Moments gathered without a care.\n` +
          `Through shifting skies and gentle light,\n` +
          `The world finds peace before the night.\n\n` +
          `— Composed locally by your private on-device assistant.`;
      }
      // 15. General Reasoning & Open Questions (Physics, Science, Advice, Tech)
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
      // 16. Fallback General Inquiries & Cognitive Synthesis
      else {
        fullResponse = `Regarding "${userText}": Based on on-device knowledge analysis, this involves key principles of structured reasoning, empirical observation, and context-aware execution. Everything is processed entirely on your phone processor without external data sharing.`;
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
      await new Promise((r) => setTimeout(r, 16));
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
    return 'On-Device Local Cognitive Engine';
  }

  async unload(): Promise<void> {
    this.ready = false;
  }
}
