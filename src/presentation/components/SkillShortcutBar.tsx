import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../shared/theme';
import { AppIcon, type IconName } from './AppIcon';

interface SkillShortcut {
  id: string;
  label: string;
  icon: IconName;
  prompt: string;
}

const SHORTCUTS: SkillShortcut[] = [
  { id: 'youtube', label: 'YouTube', icon: 'youtube', prompt: 'Play Coldplay on YouTube' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp', prompt: "Send Rahul a WhatsApp message saying I'll call you later" },
  { id: 'telegram', label: 'Telegram', icon: 'telegram', prompt: 'Send Priya on Telegram that the meeting starts at 5' },
  { id: 'google', label: 'Google', icon: 'search', prompt: 'Search Google for local AI companies' },
  { id: 'notifications', label: 'Alerts', icon: 'bell', prompt: 'Summarize my notifications' },
  { id: 'wifi', label: 'Wi-Fi', icon: 'wifi', prompt: 'Turn on Wi-Fi' },
  { id: 'hotspot', label: 'Hotspot', icon: 'cpu', prompt: 'Turn on Hotspot' },
  { id: 'notes', label: 'Notes', icon: 'file-text', prompt: 'Save a note that ' },
  { id: 'tasks', label: 'Tasks', icon: 'check-square', prompt: 'Create a high-priority task to ' },
  { id: 'reminders', label: 'Reminders', icon: 'clock', prompt: 'Remind me to ' },
  { id: 'calculator', label: 'Calculator', icon: 'cpu', prompt: 'What is 18% of 4,500?' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar', prompt: 'Schedule a project meeting for tomorrow at 3 PM' },
  { id: 'contacts', label: 'Contacts', icon: 'users', prompt: "Find Rahul's phone number" },
  { id: 'file_search', label: 'Files', icon: 'folder', prompt: 'Find the PDF containing project proposal' },
  { id: 'document_summary', label: 'Summarize', icon: 'book-open', prompt: 'Summarize this document and list 5 key points' },
  { id: 'translation', label: 'Translate', icon: 'globe', prompt: 'Translate this message into Hindi: ' },
  { id: 'writing_assistant', label: 'Writing', icon: 'edit-3', prompt: 'Rewrite this email professionally: ' },
  { id: 'meeting_notes', label: 'Meeting', icon: 'clipboard', prompt: 'Turn this transcript into meeting notes and action items: ' },
  { id: 'personal_memory', label: 'Memory', icon: 'brain', prompt: 'Remember that I prefer concise technical explanations' },
  { id: 'device_commands', label: 'Device', icon: 'battery-charging', prompt: 'What is the device battery level?' },
];

interface SkillShortcutBarProps {
  onSelectShortcut: (prompt: string) => void;
  onOpenSkillsHub?: () => void;
}

export const SkillShortcutBar: React.FC<SkillShortcutBarProps> = ({ onSelectShortcut, onOpenSkillsHub }) => {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {onOpenSkillsHub && (
          <TouchableOpacity
            style={[styles.hubPill, { backgroundColor: theme.accentPrimary }]}
            onPress={onOpenSkillsHub}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open 14 Skills Hub"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <AppIcon name="apps" size={13} color={theme.primaryActionText} />
            <Text style={[styles.hubPillText, { color: theme.primaryActionText }]}>14 Skills Hub</Text>
          </TouchableOpacity>
        )}

        {SHORTCUTS.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[
              styles.pill,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}
            onPress={() => onSelectShortcut(item.prompt)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Shortcut: ${item.label}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <AppIcon name={item.icon} size={12} color={theme.textSecondary} />
            <Text style={[styles.pillText, { color: theme.textPrimary }]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 6,
  },
  scrollContent: {
    paddingHorizontal: DesignTokens.spacing.md,
    gap: 8,
    alignItems: 'center',
  },
  hubPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
  },
  hubPillText: {
    ...Typography.smallMeta,
    fontWeight: '700',
    fontSize: 11,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  pillText: {
    ...Typography.smallMeta,
    fontSize: 11,
    fontWeight: '500',
  },
});
