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

interface WritingStudioToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const MODES = [
  { key: 'draft', label: 'Draft' },
  { key: 'rewrite', label: 'Rewrite' },
  { key: 'grammar', label: 'Fix Grammar' },
  { key: 'expand', label: 'Expand' },
] as const;

const TONES = ['Professional', 'Casual', 'Friendly', 'Concise'] as const;

export const WritingStudioToolView: React.FC<WritingStudioToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [mode, setMode] = useState<(typeof MODES)[number]['key']>('draft');
  const [tone, setTone] = useState<(typeof TONES)[number]>('Professional');
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    triggerHaptic('medium');
    setLoading(true);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'writing_assistant',
        mode,
        { text: prompt.trim(), prompt: prompt.trim(), tone: tone.toLowerCase() },
        { sessionId: `write-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setResult(res.message);
    } catch (err) {
      setResult(err instanceof Error ? err.message : 'Unable to process text.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Writing Studio"
      subtitle="On-device drafting & editing"
      icon="edit-3"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {MODES.map((m) => {
            const active = mode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                onPress={() => {
                  triggerHaptic('selection');
                  setMode(m.key);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.accentPrimary : theme.chipBg,
                    borderColor: active ? theme.accentPrimary : theme.chipBorder,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Writing mode ${m.label}`}
              >
                <Text style={[styles.chipText, { color: active ? theme.primaryActionText : theme.textSecondary }]}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {TONES.map((t) => {
            const active = tone === t;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => {
                  triggerHaptic('selection');
                  setTone(t);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.activeTabBg : theme.glassTintSecondary,
                    borderColor: active ? theme.accentPrimary : theme.glassBorder,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Tone ${t}`}
              >
                <Text style={[styles.chipText, { color: active ? theme.accentPrimary : theme.textSecondary }]}>
                  {t}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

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
          value={prompt}
          onChangeText={setPrompt}
          placeholder="Describe what to write or paste text to polish..."
          placeholderTextColor={theme.textMuted}
        />

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: prompt.trim() ? theme.accentPrimary : theme.chipBg }]}
          disabled={!prompt.trim() || loading}
          onPress={() => void handleGenerate()}
          accessibilityRole="button"
          accessibilityLabel="Generate writing output"
        >
          {loading ? (
            <ActivityIndicator color={theme.primaryActionText} />
          ) : (
            <>
              <AppIcon name="sparkles" size={16} color={prompt.trim() ? theme.primaryActionText : theme.textMuted} />
              <Text style={[styles.primaryBtnText, { color: prompt.trim() ? theme.primaryActionText : theme.textMuted }]}>
                Run Writing Assistant
              </Text>
            </>
          )}
        </TouchableOpacity>

        {result && (
          <View style={[styles.outputCard, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
            <Text style={[styles.outputTitle, { color: theme.accentPrimary }]}>Result</Text>
            <Text style={[styles.outputBody, { color: theme.textPrimary }]}>{result}</Text>
          </View>
        )}
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 12, paddingBottom: 32 },
  chipRow: { gap: 8 },
  chip: {
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  input: {
    minHeight: 150,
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
  outputCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  outputTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  outputBody: { fontSize: 14, lineHeight: 20 },
});
