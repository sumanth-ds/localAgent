import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface EmailComposerToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

export const EmailComposerToolView: React.FC<EmailComposerToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const handleCompose = async () => {
    if (!to.trim() && !subject.trim() && !body.trim()) return;
    triggerHaptic('medium');
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'email',
        'compose',
        { to: to.trim(), subject: subject.trim(), body: body.trim() },
        { sessionId: `email-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setStatus(res.message);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to open email composer.');
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Email Composer"
      subtitle="Draft & open in mail client"
      icon="send"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <TextInput
          style={[styles.input, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong, color: theme.textPrimary }]}
          value={to}
          onChangeText={setTo}
          placeholder="To (email address)..."
          placeholderTextColor={theme.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <TextInput
          style={[styles.input, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong, color: theme.textPrimary }]}
          value={subject}
          onChangeText={setSubject}
          placeholder="Subject..."
          placeholderTextColor={theme.textMuted}
        />
        <TextInput
          style={[styles.bodyInput, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong, color: theme.textPrimary }]}
          multiline
          value={body}
          onChangeText={setBody}
          placeholder="Write your email..."
          placeholderTextColor={theme.textMuted}
        />

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: to.trim() || subject.trim() ? theme.accentPrimary : theme.chipBg }]}
          disabled={!to.trim() && !subject.trim() && !body.trim()}
          onPress={() => void handleCompose()}
          accessibilityRole="button"
          accessibilityLabel="Compose email"
        >
          <AppIcon name="send" size={16} color={to.trim() || subject.trim() ? theme.primaryActionText : theme.textMuted} />
          <Text style={[styles.primaryBtnText, { color: to.trim() || subject.trim() ? theme.primaryActionText : theme.textMuted }]}>
            Open in Email App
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
  bodyInput: {
    minHeight: 160,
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
