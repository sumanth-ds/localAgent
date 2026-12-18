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

interface DocumentSummaryToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const STYLES = ['Brief', 'Detailed', 'Bullets'] as const;

export const DocumentSummaryToolView: React.FC<DocumentSummaryToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [content, setContent] = useState('');
  const [summaryStyle, setSummaryStyle] = useState<(typeof STYLES)[number]>('Bullets');
  const [output, setOutput] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSummarize = async () => {
    if (!content.trim()) return;
    triggerHaptic('medium');
    setLoading(true);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'document_summary',
        'summarize',
        { content: content.trim(), style: summaryStyle.toLowerCase() },
        { sessionId: `docsum-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setOutput(res.message);
    } catch (err) {
      setOutput(err instanceof Error ? err.message : 'Unable to summarize text.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Document Summarizer"
      subtitle="Offline key-point extraction"
      icon="book-open"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.styleRow}>
          {STYLES.map((st) => {
            const active = summaryStyle === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => {
                  triggerHaptic('selection');
                  setSummaryStyle(st);
                }}
                style={[
                  styles.styleChip,
                  {
                    backgroundColor: active ? theme.activeTabBg : theme.chipBg,
                    borderColor: active ? theme.accentPrimary : theme.chipBorder,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Summary style ${st}`}
              >
                <Text style={[styles.styleText, { color: active ? theme.accentPrimary : theme.textSecondary }]}>
                  {st}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: theme.glassTintSecondary,
              borderColor: theme.glassBorderStrong,
              color: theme.textPrimary,
            },
          ]}
          multiline
          value={content}
          onChangeText={setContent}
          placeholder="Paste article, notes, or document text to summarize locally..."
          placeholderTextColor={theme.textMuted}
        />

        <TouchableOpacity
          style={[
            styles.primaryBtn,
            { backgroundColor: content.trim() ? theme.accentPrimary : theme.chipBg },
          ]}
          disabled={!content.trim() || loading}
          onPress={() => void handleSummarize()}
          accessibilityRole="button"
          accessibilityLabel="Summarize document text"
        >
          {loading ? (
            <ActivityIndicator color={theme.primaryActionText} />
          ) : (
            <>
              <AppIcon name="sparkles" size={16} color={content.trim() ? theme.primaryActionText : theme.textMuted} />
              <Text style={[styles.primaryBtnText, { color: content.trim() ? theme.primaryActionText : theme.textMuted }]}>
                Summarize Locally
              </Text>
            </>
          )}
        </TouchableOpacity>

        {output && (
          <View style={[styles.outputCard, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
            <Text style={[styles.outputTitle, { color: theme.accentPrimary }]}>Summary</Text>
            <Text style={[styles.outputBody, { color: theme.textPrimary }]}>{output}</Text>
          </View>
        )}
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 12, paddingBottom: 32 },
  styleRow: { flexDirection: 'row', gap: 8 },
  styleChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  styleText: { fontSize: 13, fontWeight: '600' },
  input: {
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
  outputCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  outputTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  outputBody: { fontSize: 14, lineHeight: 20 },
});
