import type { IconName } from '../../components/AppIcon';
import type { AgentSkill, SkillId } from '../../../types/skills';

export type SkillSubGroupId =
  | 'productivity'
  | 'organization'
  | 'communication'
  | 'intelligence'
  | 'device'
  | 'utility';

export interface SkillSubGroup {
  id: SkillSubGroupId;
  title: string;
  subtitle: string;
  icon: IconName;
  skills: AgentSkill[];
}

export type SkillsActiveView =
  | 'hub'
  | 'notes'
  | 'reminders'
  | 'calendar'
  | 'calculator'
  | 'translation'
  | 'memory'
  | 'contacts'
  | 'file_search'
  | 'document_summary'
  | 'writing_assistant'
  | 'device_commands'
  | 'notifications'
  | 'phone'
  | 'sms'
  | 'whatsapp'
  | 'email'
  | 'agent_orchestrator';

export interface SkillCategoryMeta {
  title: string;
  subtitle: string;
  icon: IconName;
  accentColor?: string;
}

export const SKILL_CATEGORY_META: Record<SkillSubGroupId, SkillCategoryMeta> = {
  productivity: {
    title: 'Productivity & Notes',
    subtitle: 'Capture, search, pin, and organize on-device notes',
    icon: 'file-text',
  },
  organization: {
    title: 'Schedule & Reminders',
    subtitle: 'Time-sensitive alerts, alarms, and calendar scheduling',
    icon: 'calendar',
  },
  communication: {
    title: 'Communication & Messaging',
    subtitle: 'Hands-free phone calls, SMS, WhatsApp, and email drafting',
    icon: 'message-circle',
  },
  intelligence: {
    title: 'Intelligence & AI Tools',
    subtitle: 'Translation, summarization, memory retention, and writing assistants',
    icon: 'brain',
  },
  device: {
    title: 'Device & Hardware Actions',
    subtitle: 'On-device hardware controls, settings, and battery management',
    icon: 'zap',
  },
  utility: {
    title: 'Everyday Utilities',
    subtitle: 'Math calculation, local contact lookups, and fast file searches',
    icon: 'sliders',
  },
};

export function getSkillIcon(id: SkillId): IconName {
  switch (id) {
    case 'notes':
      return 'file-text';
    case 'reminders':
      return 'clock';
    case 'calculator':
      return 'cpu';
    case 'calendar':
      return 'calendar';
    case 'contacts':
      return 'users';
    case 'file_search':
      return 'folder';
    case 'document_summary':
      return 'book-open';
    case 'translation':
      return 'globe';
    case 'writing_assistant':
      return 'edit-3';
    case 'personal_memory':
      return 'brain';
    case 'device_commands':
      return 'battery-charging';
    case 'notifications':
      return 'bell';
    case 'agent_orchestrator':
      return 'layers';
    case 'phone':
      return 'phone';
    case 'sms':
      return 'message-circle';
    case 'whatsapp':
      return 'whatsapp';
    case 'email':
      return 'send';
    default:
      return 'apps';
  }
}
