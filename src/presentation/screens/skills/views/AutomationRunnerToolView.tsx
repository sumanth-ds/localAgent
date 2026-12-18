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

export const AutomationRunnerToolView: React.FC<AutomationRunnerToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [command, setCommand] = useState('');
  const [output, setOutput] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const runAutomation = async () => {
    const clean = command.trim();
    if (!clean) return;
    triggerHaptic('medium');
    setLoading(true);
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'agent_orchestrator',
        'orchestrate',
        { task: clean, command: clean },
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
      subtitle="AI-planned on-device workflows"
      icon="layers"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Text style={[styles.hintText, { color: theme.textSecondary }]}>
          Describe any task in natural language. The on-device AI model will plan the steps and automate them across tools or apps.
        </Text>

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
          value={command}
          onChangeText={setCommand}
          placeholder="Describe what you want the AI agent to plan and automate..."
          placeholderTextColor={theme.textMuted}
        />

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: command.trim() ? theme.accentPrimary : theme.chipBg }]}
          disabled={!command.trim() || loading}
          onPress={() => void runAutomation()}
          accessibilityRole="button"
          accessibilityLabel="Plan and run AI automation"
        >
          {loading ? (
            <ActivityIndicator color={theme.primaryActionText} />
          ) : (
            <>
              <AppIcon name="zap" size={16} color={command.trim() ? theme.primaryActionText : theme.textMuted} />
              <Text style={[styles.primaryBtnText, { color: command.trim() ? theme.primaryActionText : theme.textMuted }]}>
                Plan & Automate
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
  hintText: { fontSize: 13, lineHeight: 19 },
  input: {
    minHeight: 130,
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
