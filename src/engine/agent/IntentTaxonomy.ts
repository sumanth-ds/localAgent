import type { SkillId } from '../../types/skills';
import type { StructuredCommand } from './contracts/TaskContext';

export type IntentDomain = 'app_control' | 'device_action' | 'skill' | 'dialogue';

export type CanonicalIntentId =
  // Dialogue / OOD guards
  | 'dialogue.general_chat'
  | 'dialogue.information_question'
  // Navigation & Playback control
  | 'command.stop_cancel'
  | 'command.go_back'
  | 'command.scroll_down'
  | 'command.scroll_up'
  | 'command.play_next'
  | 'command.play_previous'
  | 'command.resume_task'
  // App control & search
  | 'app.open'
  | 'app.switch'
  | 'app.search'
  | 'media.play'
  // Skill intents
  | 'skill.notes.create'
  | 'skill.notes.list'
  | 'skill.notes.search'
  | 'skill.reminders.create'
  | 'skill.reminders.list'
  | 'skill.reminders.snooze'
  | 'skill.reminders.complete'
  | 'skill.calendar.create'
  | 'skill.calendar.list'
  | 'skill.calculator.eval'
  | 'skill.translation.translate'
  | 'skill.document_summary.summarize'
  | 'skill.writing_assistant.rewrite'
  | 'skill.device_commands.toggle'
  | 'skill.notifications.summarize'
  | 'skill.notifications.list'
  | 'skill.agent_orchestrator.orchestrate'
  | 'skill.phone.call'
  | 'skill.sms.send'
  | 'skill.whatsapp.send'
  | 'skill.email.send'
  | 'skill.contacts.search'
  | 'skill.file_search.search'
  | 'skill.personal_memory.remember'
  | 'skill.personal_memory.recall';

export interface IntentTaxonomyEntry {
  id: CanonicalIntentId;
  domain: IntentDomain;
  /** Mapped StructuredCommand intent when applicable */
  commandIntent?: StructuredCommand['intent'];
  /** Mapped SkillId when domain === 'skill' */
  skillId?: SkillId;
  /** Mapped Skill action when domain === 'skill' */
  skillAction?: string;
  /** Canonical seed utterances for Phase 1 Siamese prototype matching & offline evaluation */
  prototypes: readonly string[];
}

/**
 * Canonical intent taxonomy unifying App Control, Device Automation, Skills, and Dialogue guards.
 * Used both for LIDSNet label indexing and offline Siamese prototype matching.
 */
export const INTENT_TAXONOMY: readonly IntentTaxonomyEntry[] = [
  {
    id: 'dialogue.general_chat',
    domain: 'dialogue',
    commandIntent: 'GENERAL_QA',
    prototypes: [
      'hello how are you doing today',
      'tell me a joke to cheer me up',
      'good morning nice to meet you',
      'thanks for helping me out',
      'who are you and what is your name',
    ],
  },
  {
    id: 'dialogue.information_question',
    domain: 'dialogue',
    commandIntent: 'GENERAL_QA',
    prototypes: [
      'what is the capital of france',
      'explain how photosynthesis works',
      'why is the sky blue',
      'what can whatsapp do for me',
      'how does quantum computing work',
      'tell me about black holes',
    ],
  },
  {
    id: 'command.stop_cancel',
    domain: 'device_action',
    commandIntent: 'STOP_CANCEL',
    prototypes: [
      'stop that right now',
      'cancel the current action',
      'abort what you are doing',
      'never mind forget it',
    ],
  },
  {
    id: 'command.go_back',
    domain: 'device_action',
    commandIntent: 'GO_BACK',
    prototypes: [
      'go back to the previous screen',
      'navigate back one page',
      'take me back',
    ],
  },
  {
    id: 'command.scroll_down',
    domain: 'device_action',
    commandIntent: 'SCROLL',
    prototypes: [
      'scroll down the page',
      'swipe down to see more',
      'move down on the screen',
    ],
  },
  {
    id: 'command.scroll_up',
    domain: 'device_action',
    commandIntent: 'SCROLL',
    prototypes: [
      'scroll up to the top',
      'swipe up on the screen',
      'move up the list',
    ],
  },
  {
    id: 'command.play_next',
    domain: 'app_control',
    commandIntent: 'PLAY_NEXT',
    prototypes: [
      'play the next video',
      'skip to the next track',
      'next song please',
    ],
  },
  {
    id: 'command.play_previous',
    domain: 'app_control',
    commandIntent: 'PLAY_PREVIOUS',
    prototypes: [
      'play the previous song',
      'go back to the last track',
      'previous video please',
    ],
  },
  {
    id: 'command.resume_task',
    domain: 'app_control',
    commandIntent: 'RESUME_TASK',
    prototypes: [
      'continue where we left off',
      'resume playback',
      'keep going with that',
    ],
  },
  {
    id: 'app.open',
    domain: 'app_control',
    commandIntent: 'OPEN_APP',
    prototypes: [
      'open youtube app',
      'launch spotify for me',
      'start chrome browser',
      'fire up whatsapp',
      'bring up google maps',
    ],
  },
  {
    id: 'app.switch',
    domain: 'app_control',
    commandIntent: 'SWITCH_APP',
    prototypes: [
      'switch to telegram',
      'change app to youtube',
      'jump over to settings',
    ],
  },
  {
    id: 'app.search',
    domain: 'app_control',
    commandIntent: 'SEARCH',
    prototypes: [
      'search youtube for tech reviews',
      'look up italian restaurants nearby',
      'find videos about machine learning',
      'google the weather forecast',
    ],
  },
  {
    id: 'media.play',
    domain: 'app_control',
    commandIntent: 'PLAY_ITEM',
    prototypes: [
      'play some relaxing jazz music',
      'put on coldplay songs',
      'stream lo fi beats',
    ],
  },
  {
    id: 'skill.notes.create',
    domain: 'skill',
    skillId: 'notes',
    skillAction: 'create',
    prototypes: [
      'jot down a quick note about groceries',
      'save a note that the gate code is 1234',
      'write this down for me',
      'take a memo about the meeting',
    ],
  },
  {
    id: 'skill.notes.list',
    domain: 'skill',
    skillId: 'notes',
    skillAction: 'list',
    prototypes: [
      'show my saved notes',
      'list all my memos',
      'what notes do i have',
    ],
  },
  {
    id: 'skill.notes.search',
    domain: 'skill',
    skillId: 'notes',
    skillAction: 'search',
    prototypes: [
      'search my notes for wifi password',
      'find the note about project deadline',
      'look up groceries in my notes',
    ],
  },
  {
    id: 'skill.reminders.create',
    domain: 'skill',
    skillId: 'reminders',
    skillAction: 'create',
    prototypes: [
      'dont let me forget to buy milk',
      'remind me to call mom at 5 pm',
      'set an alarm reminder for laundry',
      'ping me tomorrow morning about rent',
    ],
  },
  {
    id: 'skill.reminders.list',
    domain: 'skill',
    skillId: 'reminders',
    skillAction: 'list',
    prototypes: [
      'what are my upcoming reminders',
      'show my todo list',
      'list all reminders for today',
    ],
  },
  {
    id: 'skill.reminders.snooze',
    domain: 'skill',
    skillId: 'reminders',
    skillAction: 'snooze',
    prototypes: [
      'snooze my reminder for 10 minutes',
      'push this reminder back by 30 mins',
      'delay the reminder',
    ],
  },
  {
    id: 'skill.reminders.complete',
    domain: 'skill',
    skillId: 'reminders',
    skillAction: 'complete',
    prototypes: [
      'mark the reminder as done',
      'complete my reminder',
      'check off that reminder',
    ],
  },
  {
    id: 'skill.calendar.create',
    domain: 'skill',
    skillId: 'calendar',
    skillAction: 'create',
    prototypes: [
      'schedule a dentist appointment for friday',
      'book a team meeting on my calendar',
      'add an event for dinner at 7',
    ],
  },
  {
    id: 'skill.calendar.list',
    domain: 'skill',
    skillId: 'calendar',
    skillAction: 'list',
    prototypes: [
      'whats on my schedule today',
      'show my calendar agenda',
      'do i have any meetings tomorrow',
    ],
  },
  {
    id: 'skill.calculator.eval',
    domain: 'skill',
    skillId: 'calculator',
    skillAction: 'evaluate',
    prototypes: [
      'calculate 15 percent of 240',
      'what is 48 times 12',
      'compute the sum of 125 and 375',
    ],
  },
  {
    id: 'skill.translation.translate',
    domain: 'skill',
    skillId: 'translation',
    skillAction: 'translate',
    prototypes: [
      'translate good morning into spanish',
      'how do you say thank you in japanese',
      'convert this sentence to french',
    ],
  },
  {
    id: 'skill.document_summary.summarize',
    domain: 'skill',
    skillId: 'document_summary',
    skillAction: 'summarize',
    prototypes: [
      'summarize this document for me',
      'give me the tldr of this article',
      'condense these paragraphs into bullet points',
    ],
  },
  {
    id: 'skill.writing_assistant.rewrite',
    domain: 'skill',
    skillId: 'writing_assistant',
    skillAction: 'rewrite',
    prototypes: [
      'rewrite this paragraph more professionally',
      'proofread and fix grammar in this text',
      'polish this draft to sound polite',
    ],
  },
  {
    id: 'skill.device_commands.toggle',
    domain: 'skill',
    skillId: 'device_commands',
    skillAction: 'toggle',
    prototypes: [
      'turn on the flashlight',
      'switch off wifi',
      'dim the screen brightness',
      'enable bluetooth please',
    ],
  },
  {
    id: 'skill.notifications.summarize',
    domain: 'skill',
    skillId: 'notifications',
    skillAction: 'summarize',
    prototypes: [
      'summarize my recent notifications',
      'what notifications did i miss',
      'give me a digest of unread alerts',
    ],
  },
  {
    id: 'skill.notifications.list',
    domain: 'skill',
    skillId: 'notifications',
    skillAction: 'list',
    prototypes: [
      'show all my notifications',
      'list unread notifications',
      'read out my phone alerts',
    ],
  },
  {
    id: 'skill.agent_orchestrator.orchestrate',
    domain: 'skill',
    skillId: 'agent_orchestrator',
    skillAction: 'orchestrate',
    prototypes: [
      'run my morning briefing workflow',
      'automate checking calendar and summarizing notes',
      'orchestrate a multi step task across apps',
    ],
  },
  {
    id: 'skill.phone.call',
    domain: 'skill',
    skillId: 'phone',
    skillAction: 'call',
    prototypes: [
      'give mom a phone call',
      'dial john on speaker',
      'ring alex right now',
    ],
  },
  {
    id: 'skill.sms.send',
    domain: 'skill',
    skillId: 'sms',
    skillAction: 'send',
    prototypes: [
      'shoot a text message to sarah',
      'send an sms to dad saying im home',
      'text alex that im running late',
    ],
  },
  {
    id: 'skill.whatsapp.send',
    domain: 'skill',
    skillId: 'whatsapp',
    skillAction: 'send',
    prototypes: [
      'ping rahul on whatsapp',
      'send a whatsapp message to priya',
      'message sam on whatsapp saying hello',
    ],
  },
  {
    id: 'skill.email.send',
    domain: 'skill',
    skillId: 'email',
    skillAction: 'send',
    prototypes: [
      'draft an email to my manager',
      'send an email to hr about leave',
      'compose a mail to support',
    ],
  },
  {
    id: 'skill.contacts.search',
    domain: 'skill',
    skillId: 'contacts',
    skillAction: 'search',
    prototypes: [
      'find johns phone number',
      'look up sarah in my contacts',
      'what is moms email address',
    ],
  },
  {
    id: 'skill.file_search.search',
    domain: 'skill',
    skillId: 'file_search',
    skillAction: 'search',
    prototypes: [
      'find my resume pdf on the phone',
      'search local files for tax invoice',
      'locate the downloaded boarding pass',
    ],
  },
  {
    id: 'skill.personal_memory.remember',
    domain: 'skill',
    skillId: 'personal_memory',
    skillAction: 'save',
    prototypes: [
      'remember that my bike lock code is 4829',
      'keep in mind i prefer window seats',
      'store this fact in memory',
    ],
  },
  {
    id: 'skill.personal_memory.recall',
    domain: 'skill',
    skillId: 'personal_memory',
    skillAction: 'search',
    prototypes: [
      'what is my bike lock code',
      'recall what i told you about my preferences',
      'search my personal memory',
    ],
  },
];

export const INTENT_TAXONOMY_BY_ID: ReadonlyMap<CanonicalIntentId, IntentTaxonomyEntry> = new Map(
  INTENT_TAXONOMY.map((entry) => [entry.id, entry])
);
