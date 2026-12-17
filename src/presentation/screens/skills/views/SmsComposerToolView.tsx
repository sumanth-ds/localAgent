import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface SmsComposerToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const TEMPLATES = ['On my way!', 'Call you in 5 mins', 'Running slightly late'] as const;

export const SmsComposerToolView: React.FC<SmsComposerToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const handleSend = async () => {
    if (!recipient.trim() || !message.trim()) return;
    triggerHaptic('medium');
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'sms',
        'send',
        { contact: recipient.trim(), phoneNumber: recipient.trim(), message: message.trim() },
        { sessionId: `sms-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setStatus(res.message);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to open SMS composer.');
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Messages (SMS)"
      subtitle="Compose & send text messages"
      icon="message-circle"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <TextInput
          style={[styles.input, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong, color: theme.textPrimary }]}
          value={recipient}
          onChangeText={setRecipient}
          placeholder="Recipient name or phone number..."
          placeholderTextColor={theme.textMuted}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {TEMPLATES.map((tpl) => (
            <TouchableOpacity
              key={tpl}
              onPress={() => {
                triggerHaptic('selection');
                setMessage(tpl);
              }}
              style={[styles.chip, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}
              accessibilityRole="button"
              accessibilityLabel={`Use template ${tpl}`}
            >
              <Text style={[styles.chipText, { color: theme.textSecondary }]}>{tpl}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <TextInput
          style={[styles.bodyInput, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong, color: theme.textPrimary }]}
          multiline
          value={message}
          onChangeText={setMessage}
          placeholder="Type your SMS message..."
          placeholderTextColor={theme.textMuted}
        />

        <TouchableOpacity
          style={[
            styles.primaryBtn,
            { backgroundColor: recipient.trim() && message.trim() ? theme.accentPrimary : theme.chipBg },
          ]}
          disabled={!recipient.trim() || !message.trim()}
          onPress={() => void handleSend()}
          accessibilityRole="button"
          accessibilityLabel="Send SMS message"
        >
          <AppIcon name="send" size={16} color={recipient.trim() && message.trim() ? theme.primaryActionText : theme.textMuted} />
          <Text style={[styles.primaryBtnText, { color: recipient.trim() && message.trim() ? theme.primaryActionText : theme.textMuted }]}>
            Send SMS
          </Text>
        </TouchableOpacity>

        {status && <Text style={[styles.statusText, { color: theme.textSecondary }]}>{status}</Text>}
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 12 },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  chipRow: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  bodyInput: {
    minHeight: 140,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
  statusText: { fontSize: 13, textAlign: 'center' },
});
