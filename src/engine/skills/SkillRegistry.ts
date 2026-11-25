import type { AgentSkill, SkillHealth, SkillId, SkillActionResult } from '../../types/skills';
import { NotesSkill } from './NotesSkill';
import { TasksSkill } from './TasksSkill';
import { RemindersSkill } from './RemindersSkill';
import { CalculatorSkill } from './CalculatorSkill';
import { CalendarSkill } from './CalendarSkill';
import { ContactsSkill } from './ContactsSkill';
import { FileSearchSkill } from './FileSearchSkill';
import { DocumentSummarySkill } from './DocumentSummarySkill';
import { TranslationSkill } from './TranslationSkill';
import { WritingSkill } from './WritingSkill';
import { MeetingNotesSkill } from './MeetingNotesSkill';
import { MemorySkill } from './MemorySkill';
import { DeviceCommandsSkill } from './DeviceCommandsSkill';
import { NotificationSkill } from './NotificationSkill';
import { AgentOrchestratorSkill } from './AgentOrchestratorSkill';
import { PhoneSkill } from './PhoneSkill';
import { SMSSkill } from './SMSSkill';
import { WhatsAppSkill } from './WhatsAppSkill';
import { EmailSkill } from './EmailSkill';
import { DialogueIntentClassifier } from '../agent/DialogueIntentClassifier';
import {
  requiresSkillActionConfirmation,
  resolveConfirmationRequirement,
  mapTargetToConfirmationCategory,
} from '../security/ConfirmationPolicy';
import { useSettingsStore } from '../../state/useSettingsStore';
import { ensureAndroidPermissions } from '../security/AndroidPermissionManager';

export class SkillRegistry {
  private static instance: SkillRegistry | null = null;
  private skills = new Map<SkillId, AgentSkill>();

  private constructor() {
    this.registerAllSkills();
  }

  static getInstance(): SkillRegistry {
    if (!this.instance) {
      this.instance = new SkillRegistry();
    }
    return this.instance;
  }

  private registerAllSkills(): void {
    const list: AgentSkill[] = [
      new NotesSkill(),
      new TasksSkill(),
      new RemindersSkill(),
      new CalculatorSkill(),
      new CalendarSkill(),
      new ContactsSkill(),
      new FileSearchSkill(),
      new DocumentSummarySkill(),
      new TranslationSkill(),
      new WritingSkill(),
      new MeetingNotesSkill(),
      new MemorySkill(),
      new DeviceCommandsSkill(),
      new NotificationSkill(),
      new AgentOrchestratorSkill(),
      // New refactored skills
      new PhoneSkill(),
      new SMSSkill(),
      new WhatsAppSkill(),
      new EmailSkill(),
    ];

    for (const skill of list) {
      this.skills.set(skill.id, skill);
    }
  }

  getSkill(id: SkillId): AgentSkill | undefined {
    return this.skills.get(id);
  }

  getAllSkills(): AgentSkill[] {
    return Array.from(this.skills.values());
  }

  getAllHealthReports(): SkillHealth[] {
    return this.getAllSkills().map((s) => s.getHealth());
  }

  /**
   * Enhanced intent classification using new skill contracts.
   */
  classifyIntent(utterance: string): { skillId: SkillId; action: string; params: Record<string, unknown> } | null {
    if (DialogueIntentClassifier.isInformationRequest(utterance) && !DialogueIntentClassifier.isDirectActionRequest(utterance)) {
      return null;
    }
    // First, try using new skill contracts with parseIntent
    for (const skill of this.getAllSkills()) {
      const parsableSkill = skill as { parseIntent?: (u: string) => { skill: SkillId; action: string; params?: Record<string, unknown> } | null };
      if (typeof parsableSkill.parseIntent === 'function') {
        const intent = parsableSkill.parseIntent(utterance);
        if (intent) {
          return {
            skillId: intent.skill,
            action: intent.action,
            params: intent.params || {},
          };
        }
      }
    }

    // Fallback to original deterministic classification
    return this.classifyIntentLegacy(utterance);
  }

  /**
   * Legacy deterministic intent classification for backward compatibility.
   */
  private classifyIntentLegacy(rawUtterance: string): { skillId: SkillId; action: string; params: Record<string, unknown> } | null {
    const attachment = rawUtterance.match(/\n\nExtracted text from [^:\n]+:\n([\s\S]*)$/);
    const utterance = attachment ? rawUtterance.slice(0, attachment.index).trim() : rawUtterance;
    const attachedContent = attachment?.[1]?.trim();
    const lower = utterance.toLowerCase().trim();

    if (/\b(?:draft|compose|write|send)\s+(?:an?\s+)?e-?mail\b/.test(lower)) {
      const recipient = utterance.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)?.[0];
      if (recipient) {
        const subject = utterance.match(/\bsubject\s*[:=]?\s*(.+?)(?=\s+\b(?:saying|body|message)\b|$)/i)?.[1]?.trim() || '';
        const body = utterance.match(/\b(?:saying|body|message)\s*[:=]?\s*(.+)$/i)?.[1]?.trim() || attachedContent || '';
        const refineBody = /\b(?:professionally|professional(?:ly)?|rewrite|rephrase|proofread|improve|correct grammar|fix grammar)\b/i.test(utterance);
        return {
          skillId: 'email',
          action: 'compose',
          params: {
            to: recipient,
            subject,
            body,
            refineBody,
            refinementInstruction: refineBody
              ? 'Professionally refine the email body while preserving all facts, dates, amounts, names, and commitments.'
              : undefined,
          },
        };
      }
    }

    // 1. Math / Calculation
    const mathMatch = lower.match(/(\d+\s*%\s*(?:of|\*)\s*\d+|[\d\s+\-*/()^.]{3,})/i);
    const hasMathWords = lower.includes('calculate') || lower.includes('what is') || lower.includes('compute') || lower.includes('% of');
    const hasMathOperator = /[+\-*/^%]/.test(lower);
    if ((hasMathWords && hasMathOperator) || (hasMathOperator && !lower.includes('pm') && !lower.includes('am') && !lower.includes(':') && mathMatch)) {
      const expr = lower.replace(/^(?:calculate|compute|what is|solve)\s*/i, '').replace(/[?=]/g, '').trim();
      return { skillId: 'calculator', action: 'calculate', params: { expression: expr } };
    }

    // 2. Flashlight / Torch
    if (lower.includes('torch') || lower.includes('flashlight') || lower.includes('flash light')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return { skillId: 'device_commands', action: 'torch', params: { enabled: enable } };
    }

    // 2b. Wi-Fi Control
    if (lower.includes('wifi') || lower.includes('wi-fi')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return { skillId: 'device_commands', action: 'wifi', params: { enabled: enable } };
    }

    // 2c. Hotspot / Tethering
    if (lower.includes('hotspot') || lower.includes('tethering')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return { skillId: 'device_commands', action: 'hotspot', params: { enabled: enable } };
    }

    // 2d. Mobile Data / Cellular Network
    if (lower.includes('mobile net') || lower.includes('mobile data') || lower.includes('cellular') || lower.includes('turn on data') || lower.includes('turn off data')) {
      const enable = !lower.includes('off') && !lower.includes('disable');
      return { skillId: 'device_commands', action: 'mobile_data', params: { enabled: enable } };
    }

    // 2e. Bluetooth
    if (lower.includes('bluetooth')) {
      return { skillId: 'device_commands', action: 'bluetooth', params: {} };
    }

    // 2f. Notifications (Summarize & Reply)
    if (lower.includes('notification') || lower.includes('unread messages') || lower.includes('read my notifications')) {
      if (lower.includes('reply') || lower.includes('respond')) {
        const text = utterance.replace(/.*(?:reply|respond)\s*(?:saying|with|to)?\s*[:,-]?\s*/i, '').trim();
        return { skillId: 'notifications', action: 'reply', params: { replyText: text || 'Acknowledged' } };
      }
      return { skillId: 'notifications', action: 'summarize', params: {} };
    }

    // 3. Battery
    if (lower.includes('battery') || lower.includes('charge level') || lower.includes('power remaining')) {
      return { skillId: 'device_commands', action: 'battery', params: {} };
    }

    // 4. Reminders
    if (/^(?:please\s+)?(?:remind me|set (?:a )?reminder|create (?:a )?reminder)\b/i.test(lower)) {
      const content = utterance.replace(/^(?:please\s+)?(?:remind me(?:\s+to)?|set (?:a )?reminder(?:\s+to)?|create (?:a )?reminder(?:\s+to)?)\s*/i, '').trim();
      const when = content.match(/\b(?:in\s+\d+\s+(?:minutes?|mins?|hours?|hrs?|days?)|tomorrow(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|today(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|on\s+\w+(?:\s+\d{1,2})?)\b/i);
      const dueTime = when?.[0] || 'in 1 hour';
      const title = when ? content.slice(0, when.index).replace(/[,:;\s]+$/, '').trim() : content.replace(/^(?:to\s+)?/, '').trim();
      return { skillId: 'reminders', action: 'create', params: { title, dueTime } };
    }

    // 5. Tasks
    if (lower.includes('task') || lower.includes('todo') || lower.includes('to-do')) {
      if (lower.includes('create') || lower.includes('add') || lower.includes('new') || lower.includes('save') || lower.includes('set')) {
        const priority = lower.includes('urgent') ? 'urgent' : lower.includes('high') ? 'high' : lower.includes('low') ? 'low' : 'medium';
        const cleanTitle = utterance.replace(/.*(?:create|add|new|save|set)\s*(?:a\s*)?(?:high-priority|urgent|low-priority|medium-priority)?\s*task\s*(?:to|for)?\s*/i, '').trim();
        return { skillId: 'tasks', action: 'create', params: { title: cleanTitle || utterance, priority } };
      }
      if (lower.includes('list') || lower.includes('show') || lower.includes('pending') || lower.includes('my tasks')) {
        return { skillId: 'tasks', action: 'list', params: {} };
      }
      if (lower.includes('complete') || lower.includes('done') || lower.startsWith('finish') || lower.includes('mark done') || lower.includes('mark complete')) {
        return { skillId: 'tasks', action: 'complete', params: {} };
      }
      const priority = lower.includes('urgent') ? 'urgent' : lower.includes('high') ? 'high' : lower.includes('low') ? 'low' : 'medium';
      const cleanTitle = utterance.replace(/.*(?:create|add|new)\s*(?:high-priority|urgent|low-priority)?\s*task\s*(?:to|for)?\s*/i, '').trim();
      return { skillId: 'tasks', action: 'create', params: { title: cleanTitle || utterance, priority } };
    }

    // 6. Notes
    if (lower.includes('note') && !lower.includes('meeting')) {
      if (/^(?:please\s+)?(?:list|show|display|open)\s+(?:all\s+)?(?:my\s+)?notes?\b/i.test(utterance.trim())) {
        return { skillId: 'notes', action: 'list', params: {} };
      }
      const searchMatch = utterance.match(/^(?:please\s+)?(?:search|find)\s+(?:my\s+)?notes?\s+(?:for|about)\s+(.+)$/i);
      if (searchMatch) {
        const q = searchMatch[1].trim();
        if (!q) return null;
        return { skillId: 'notes', action: 'search', params: { query: q } };
      }
      const createMatch = utterance.match(/^(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|please\s+)?(?:save|take|create|write|add|make|note\s+down)\s+(?:me\s+)?(?:a\s+)?note\s*(?:that|about|saying|:)?\s+(.+)$/i);
      if (createMatch?.[1]?.trim()) {
        return { skillId: 'notes', action: 'create', params: { title: 'Personal Note', content: createMatch[1].trim() } };
      }
      // Mentioning notes, asking about them, or talking about note creation is
      // not consent to write one. Let the conversational model answer instead.
      return null;
    }

    // 7. Meeting Notes
    if (lower.includes('meeting note') || lower.includes('meeting transcript') || lower.includes('minutes of')) {
      const raw = attachedContent || utterance.replace(/.*(?:turn|convert|summarize|extract)?\s*(?:this|the)?\s*(?:meeting|transcript)\s*(?:into|to|as)?\s*/i, '').trim();
      return { skillId: 'meeting_notes', action: 'structure', params: { transcript: raw || utterance, title: 'Meeting Notes' } };
    }

    // 8. Translation
    if (lower.includes('translate') || lower.includes('in hindi') || lower.includes('in spanish') || lower.includes('in french')) {
      const langMatch = lower.match(/(?:into|to|in)\s+([a-z]+)\s*$/i);
      const target = langMatch?.[1] || 'Hindi';
      const textToTranslate = attachedContent || utterance
        .replace(/^.*?\btranslate\b\s*(?:this\s*)?(?:message|text)?\s*/i, '')
        .replace(/\s+(?:into|to|in)\s+[a-z]+\s*$/i, '')
        .replace(/^[:,-]\s*/, '')
        .trim();
      return { skillId: 'translation', action: 'translate', params: { text: textToTranslate, targetLanguage: target } };
    }

    // 9. Writing Assistant
    const contentSeparator = utterance.indexOf(':');
    const directive = contentSeparator >= 0 ? utterance.slice(0, contentSeparator).trim() : utterance;
    const directiveLower = directive.toLowerCase();
    if (/\b(?:rewrite|rephrase|improve|proofread|professionalize|simplify|shorten|shorter|expand|correct grammar|fix grammar|trim whitespace|remove extra spaces|normalize line endings|capitalize first letter|normalize punctuation|draft (?:an? )?(?:email|message)|make (?:this )?(?:note|email|message|text )?(?:more )?(?:professional|formal|friendly|concise|shorter|simpler))\b/i.test(directive)) {
      const style = directiveLower.includes('professional') ? 'professional' : directiveLower.includes('casual') || directiveLower.includes('friendly') ? 'casual' : directiveLower.includes('concise') || directiveLower.includes('shorter') ? 'concise' : 'formal';
      const operation = /\b(?:proofread|correct grammar|fix grammar)\b/i.test(directive)
        ? 'GRAMMAR_FIX'
        : /\b(?:trim whitespace|remove extra spaces|normalize line endings|capitalize first letter|normalize punctuation)\b/i.test(directive)
          ? 'GRAMMAR_FIX'
        : /\b(?:shorten|shorter|concise)\b/i.test(directive)
          ? 'SHORTEN'
          : /\bsimplify\b/i.test(directive)
            ? 'SIMPLIFY'
            : /\bexpand\b/i.test(directive)
              ? 'EXPAND'
              : /\b(?:professionalize|professionally|professional)\b/i.test(directive)
                ? 'PROFESSIONALIZE'
                : /\brephrase\b/i.test(directive) ? 'REPHRASE' : 'REWRITE';
      const instructionPrefix = /^(?:please\s+)?(?:(?:rewrite|rephrase|improve|proofread|professionalize|simplify|shorten|expand|correct grammar|fix grammar|trim whitespace|remove extra spaces|normalize line endings|capitalize first letter|normalize punctuation)\s+(?:this\s+)?(?:note|email|message|text)?\s*(?:more\s+)?(?:professionally|professional|formally|formal|casually|friendly|concisely|concise|shorter|simpler)?|make\s+(?:this\s+)?(?:note|email|message|text)?\s*(?:more\s+)?(?:professional|formal|friendly|concise|shorter|simpler)|(?:draft\s+(?:an?\s+)?(?:email|message)))\s*[:,-]?\s*/i;
      const clean = attachedContent || utterance.replace(instructionPrefix, '').trim();
      if (!clean) return null;
      const instruction = contentSeparator >= 0
        ? utterance.slice(0, contentSeparator).trim()
        : utterance;
      const action = /\bdraft (?:an? )?(?:email|message)\b/i.test(utterance) ? 'draft' : 'rewrite';
      return {
        skillId: 'writing_assistant',
        action,
        params: {
          text: clean || utterance,
          style,
          operation,
          instruction,
        },
      };
    }

    // 10. Document Summarization
    if (/\b(summarize|summary)\b/.test(lower) && !/\b(find|search|list|locate)\b/.test(lower)) {
      const clean = utterance.replace(/^.*?\b(?:summarize|summary)\b\s*(?:this\s*)?(?:pdf|document|file|text)?\s*[:,-]?\s*/i, '').trim();
      return { skillId: 'document_summary', action: 'summarize', params: { content: attachedContent || clean, fileName: 'Document' } };
    }

    // 11. Contacts
    if (lower.includes('contact') || lower.includes("phone number") || lower.includes("email of") || lower.startsWith('find rahul') || lower.startsWith('call ')) {
      const q = utterance
        .replace(/.*(?:find|get|show|search)\s*(?:for\s*)?(?:the\s*)?/i, '')
        .replace(/('s\s*(?:phone|number|email|contact).*)/i, '')
        .replace(/(?:phone|number|email|contact)\s*(?:of|for)?/gi, '')
        .replace(/[?.!,:;]/g, '')
        .trim();
      return { skillId: 'contacts', action: 'search', params: { query: q } };
    }

    // 12. File Search
    if (/\b(find|search|list|locate|show)\b/.test(lower) && /\b(file|files|pdf|document|documents|downloads)\b/.test(lower)) {
      const isPdf = lower.includes('pdf');
      const q = utterance
        .replace(/^.*?\b(?:find|search|list|locate|show)\b\s*/i, '')
        .replace(/^(?:me\s+)?(?:my\s+)?(?:the\s+)?(?:file|files|pdf|document|documents|docs|downloads?)\b\s*/i, '')
        .replace(/^(?:for|about|named|called|containing)\s+/i, '')
        .replace(/[?.!,:;]/g, '')
        .trim();
      return { skillId: 'file_search', action: 'search', params: { query: q, fileType: isPdf ? 'pdf' : '' } };
    }

    // 13. Calendar
    if (lower.includes('calendar') || lower.includes('schedule a') || lower.includes('book a meeting')) {
      const match = utterance.match(/schedule\s*(?:a\s*)?(.*?)\s*(?:for|at|on)\s*(.*)/i);
      const title = match ? match[1].trim() : 'Project Meeting';
      const time = match ? match[2].trim() : 'Tomorrow at 3 PM';
      return { skillId: 'calendar', action: 'create', params: { title, time } };
    }

    // 14. Personal Memory
    if (lower.includes('remember that') || lower.includes('remember:') || lower.includes('my memory')) {
      if (lower.includes('what do you remember') || lower.includes('show memories')) {
        return { skillId: 'personal_memory', action: 'list', params: {} };
      }
      const fact = utterance.replace(/.*remember (?:that\s*)?/i, '').trim();
      return { skillId: 'personal_memory', action: 'save', params: { fact } };
    }

    return null;
  }

  async executeSkill(id: SkillId, action: string, params: unknown, context?: import('../../types/tools').ToolContext): Promise<SkillActionResult> {
    if (context?.signal?.aborted) {
      return { success: false, message: 'Action cancelled before it started.', error: 'CANCELLED' };
    }
    const skill = this.skills.get(id);
    if (!skill) {
      return { success: false, message: `Skill "${id}" not found.`, error: 'NOT_FOUND' };
    }
    if (!skill.supportedActions.includes(action)) {
      return {
        success: false,
        message: `${skill.name} does not support the "${action}" action.`,
        error: 'UNSUPPORTED',
      };
    }

    const appPermissionKey: Partial<Record<SkillId, keyof ReturnType<typeof useSettingsStore.getState>['appPermissions']>> = {
      whatsapp: 'whatsapp', phone: 'phone', sms: 'sms', device_commands: 'system',
    };
    const permissionKey = appPermissionKey[id];
    const appPermission = permissionKey
      ? useSettingsStore.getState().appPermissions[permissionKey]
      : 'FULL';
    if (appPermission === 'BLOCKED') {
      return {
        success: false,
        message: `${skill.name} actions are blocked in App Permissions settings.`,
        error: 'PERMISSION_BLOCKED',
      };
    }

    const isConfirmedByUser = context?.isConfirmedByUser ?? false;
    const needsConfirmation = resolveConfirmationRequirement({
      category: mapTargetToConfirmationCategory(id),
      isConfirmedByUser,
      appPermission,
      defaultRequiresConfirmation: requiresSkillActionConfirmation(
        id,
        action,
        skill.securityTier,
        isConfirmedByUser
      ),
    });
    if (needsConfirmation) {
      return {
        success: false,
        message: `Explicit user confirmation is required before ${skill.name} can run. No action was performed.`,
        error: 'CONFIRMATION_REQUIRED',
      };
    }

    const requiredPermissions = id === 'device_commands' && action === 'torch'
      ? ['android.permission.CAMERA']
      : skill.requiredPermissions;
    const permissionResult = await ensureAndroidPermissions(requiredPermissions);
    if (!permissionResult.granted) {
      return {
        success: false,
        message: permissionResult.message || `${skill.name} permission is required before this action can run.`,
        error: permissionResult.error || 'PERMISSION_DENIED',
      };
    }

    if (context?.signal?.aborted) {
      return { success: false, message: 'Action cancelled before it started.', error: 'CANCELLED' };
    }
    return await skill.execute(action, params, context);
  }
}
