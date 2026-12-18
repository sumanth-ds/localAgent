import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface NotificationsToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

export const NotificationsToolView: React.FC<NotificationsToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [summary, setSummary] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSummarize = async () => {
    triggerHaptic('light');
    setLoading(true);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'notifications',
        'summarize',
        {},
        { sessionId: `notif-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setSummary(res.message);
    } catch (err) {
      setSummary(err instanceof Error ? err.message : 'Unable to read notifications.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickReply = async () => {
    if (!replyText.trim()) return;
    triggerHaptic('medium');
    setLoading(true);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'notifications',
        'reply',
        { replyText: replyText.trim() },
        { sessionId: `notif-reply-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setSummary(res.message);
      setReplyText('');
    } catch (err) {
      setSummary(err instanceof Error ? err.message : 'Quick reply failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Notification Center"
      subtitle="Summarize & quick-reply"
      icon="bell"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.accentPrimary }]}
          onPress={() => void handleSummarize()}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Summarize recent notifications"
        >
          {loading ? (
            <ActivityIndicator color={theme.primaryActionText} />
          ) : (
            <>
              <AppIcon name="bell" size={16} color={theme.primaryActionText} />
              <Text style={[styles.primaryBtnText, { color: theme.primaryActionText }]}>
                Read & Summarize Notifications
              </Text>
            </>
          )}
        </TouchableOpacity>

        {summary && (
          <View style={[styles.card, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
            <Text style={[styles.cardTitle, { color: theme.accentPrimary }]}>Inbox Digest</Text>
            <Text style={[styles.cardBody, { color: theme.textPrimary }]}>{summary}</Text>
          </View>
        )}

        <View style={[styles.card, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Quick Reply</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorder, color: theme.textPrimary }]}
            value={replyText}
            onChangeText={setReplyText}
            placeholder="Type a quick reply to latest notification..."
            placeholderTextColor={theme.textMuted}
          />
          <TouchableOpacity
            style={[styles.replyBtn, { backgroundColor: replyText.trim() ? theme.accentSecondary : theme.chipBg }]}
            disabled={!replyText.trim() || loading}
            onPress={() => void handleQuickReply()}
            accessibilityRole="button"
            accessibilityLabel="Send quick reply"
          >
            <Text style={[styles.replyBtnText, { color: replyText.trim() ? theme.primaryActionText : theme.textMuted }]}>
              Send Reply
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 14 },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  cardTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  cardBody: { fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  replyBtn: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyBtnText: { fontSize: 14, fontWeight: '700' },
});
