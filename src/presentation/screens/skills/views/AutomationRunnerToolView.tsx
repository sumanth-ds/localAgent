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

interface AutomationRunnerToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const PRESETS = [
  'Check battery level and summarize notifications',
  'Turn on Wi-Fi and open Calendar',
  'Remind me to drink water in 1 hour',
] as const;

export const AutomationRunnerToolView: React.FC<AutomationRunnerToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [command, setCommand] = useState('');
  const [output, setOutput] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const runAutomation = async (cmdText = command) => {
    const clean = cmdText.trim();
    if (!clean) return;
    triggerHaptic('medium');
    setLoading(true);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'agent_orchestrator',
        'run',
        { command: clean, query: clean },
        { sessionId: `orch-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setOutput(res.message);
    } catch (err) {
      setOutput(err instanceof Error ? err.message : 'Automation execution failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Automation Studio"
      subtitle="Multi-step on-device workflows"
      icon="layers"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>Quick Workflows</Text>
        <View style={styles.presetList}>
          {PRESETS.map((preset) => (
            <TouchableOpacity
              key={preset}
              style={[styles.presetCard, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}
              onPress={() => {
                setCommand(preset);
                void runAutomation(preset);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Run workflow ${preset}`}
            >
              <AppIcon name="play" size={14} color={theme.accentPrimary} />
              <Text style={[styles.presetText, { color: theme.textPrimary }]}>{preset}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          style={[styles.input, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong, color: theme.textPrimary }]}
          multiline
          value={command}
          onChangeText={setCommand}
          placeholder="Describe a multi-step phone or tool workflow..."
          placeholderTextColor={theme.textMuted}
        />

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: command.trim() ? theme.accentPrimary : theme.chipBg }]}
          disabled={!command.trim() || loading}
          onPress={() => void runAutomation()}
          accessibilityRole="button"
          accessibilityLabel="Run custom automation"
        >
          {loading ? (
            <ActivityIndicator color={theme.primaryActionText} />
          ) : (
            <>
              <AppIcon name="zap" size={16} color={command.trim() ? theme.primaryActionText : theme.textMuted} />
              <Text style={[styles.primaryBtnText, { color: command.trim() ? theme.primaryActionText : theme.textMuted }]}>
                Run Workflow
              </Text>
            </>
          )}
        </TouchableOpacity>

        {output && (
          <View style={[styles.outputCard, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
            <Text style={[styles.outputTitle, { color: theme.accentPrimary }]}>Execution Result</Text>
            <Text style={[styles.outputBody, { color: theme.textPrimary }]}>{output}</Text>
          </View>
        )}
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 12, paddingBottom: 32 },
  sectionLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  presetList: { gap: 8 },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  presetText: { fontSize: 13, fontWeight: '600', flex: 1 },
  input: {
    minHeight: 100,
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
