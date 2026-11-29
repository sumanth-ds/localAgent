import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useTheme } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import type { AgentSkill, SkillActionResult } from '../../../../types/skills';
import { getSkillIcon } from '../types';

interface SkillDetailModalProps {
  visible: boolean;
  skill: AgentSkill | null;
  onClose: () => void;
  onOpenWorkspace?: (skillId: string) => void;
  onExecutePrompt?: (prompt: string) => void;
}

export const SkillDetailModal: React.FC<SkillDetailModalProps> = ({
  visible,
  skill,
  onClose,
  onOpenWorkspace,
  onExecutePrompt,
}) => {
  const theme = useTheme();

  const [selectedAction, setSelectedAction] = useState<string>('');
  const [paramInput, setParamInput] = useState<string>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [executionResult, setExecutionResult] = useState<SkillActionResult | null>(null);

  // Set default action and smart preset parameter when skill changes
  useEffect(() => {
    if (skill && skill.supportedActions.length > 0) {
      const defaultAction = skill.supportedActions[0];
      setSelectedAction(defaultAction);
      setParamInput(getDefaultParamForSkill(skill.id, defaultAction));
      setExecutionResult(null);
    }
  }, [skill]);

  if (!skill) return null;

  const hasDedicatedWorkspace = [
    'notes',
    'tasks',
    'reminders',
    'calculator',
    'personal_memory',
  ].includes(skill.id);

  const handleActionSelect = (act: string) => {
    triggerHaptic('selection');
    setSelectedAction(act);
    setParamInput(getDefaultParamForSkill(skill.id, act));
    setExecutionResult(null);
  };

  const handleRunAction = async () => {
    if (!selectedAction) return;
    triggerHaptic('light');

    setIsRunning(true);
    setExecutionResult(null);

    let parsedParams: Record<string, unknown> = {};
    if (paramInput.trim()) {
      try {
        parsedParams = JSON.parse(paramInput);
      } catch {
        // Fallback for string input based on skill
        parsedParams = buildParamFallback(skill.id, selectedAction, paramInput.trim());
      }
    }

    try {
      const res = await skill.execute(selectedAction, parsedParams, {
        sessionId: `tester-${Date.now()}`,
        timestamp: Date.now(),
        isConfirmedByUser: true,
      });
      setExecutionResult(res);
    } catch (err: unknown) {
      setExecutionResult({
        success: false,
        message: err instanceof Error ? err.message : String(err || 'Skill execution encountered an error.'),
        error: String(err),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const health = skill.getHealth();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.modalSheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {/* Header */}
          <View style={styles.sheetHeader}>
            <View style={styles.headerLeft}>
              <View style={[styles.iconBox, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name={getSkillIcon(skill.id)} size={24} color={theme.accentPrimary} />
              </View>
              <View style={styles.titleWrap}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>{skill.name}</Text>
                <View style={styles.headerBadges}>
                  <View style={[styles.tag, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                    <Text style={[styles.tagText, { color: theme.textSecondary }]}>{skill.category}</Text>
                  </View>
                  <View
                    style={[
                      styles.tag,
                      {
                        backgroundColor:
                          skill.securityTier === 1
                            ? theme.isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.12)'
                            : theme.isDark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.12)',
                        borderColor: skill.securityTier === 1 ? theme.accentSecondary : theme.accentWarning,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.tagText,
                        { color: skill.securityTier === 1 ? theme.accentSecondary : theme.accentWarning, fontWeight: '700' },
                      ]}
                    >
                      Tier {skill.securityTier}: {skill.securityTier === 1 ? 'Safe On-Device' : 'Confirmed'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.chipBg }]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <AppIcon name="close" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Description Card */}
            <View style={[styles.infoCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>DESCRIPTION</Text>
              <Text style={[styles.infoText, { color: theme.textPrimary }]}>{skill.description}</Text>
            </View>

            {/* Health & Availability */}
            <View style={[styles.infoCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>STATUS</Text>
                <View style={styles.healthStatusRow}>
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: health.isAvailable ? theme.accentSecondary : theme.accentDanger },
                    ]}
                  />
                  <Text style={[styles.statusText, { color: health.isAvailable ? theme.accentSecondary : theme.accentDanger }]}>
                    {health.status.toUpperCase()} ({health.executionCount} runs)
                  </Text>
                </View>
              </View>
              <Text style={[styles.permissionsTitle, { color: theme.textSecondary }]}>
                {skill.requiredPermissions.length > 0
                  ? `Required permissions: ${skill.requiredPermissions.join(', ')}`
                  : '✓ 100% On-Device execution without cloud dependency'}
              </Text>
            </View>

            {/* Interactive Action Tester */}
            <View style={[styles.infoCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>SUPPORTED ACTIONS</Text>
              <View style={styles.actionsWrap}>
                {skill.supportedActions.map((act) => {
                  const isSel = selectedAction === act;
                  return (
                    <TouchableOpacity
                      key={act}
                      onPress={() => handleActionSelect(act)}
                      style={[
                        styles.actionChip,
                        {
                          backgroundColor: isSel ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSel ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Select action ${act}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={[
                          styles.actionChipText,
                          {
                            color: isSel ? theme.accentPrimary : theme.textSecondary,
                            fontWeight: isSel ? '700' : '500',
                          },
                        ]}
                      >
                        {act}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.paramLabel, { color: theme.textSecondary }]}>
                Action Parameters (JSON or text):
              </Text>
              <TextInput
                style={[
                  styles.paramInput,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                value={paramInput}
                onChangeText={setParamInput}
                multiline
                placeholder="Enter parameters..."
                placeholderTextColor={theme.textMuted}
              />

              <TouchableOpacity
                style={[
                  styles.executeBtn,
                  { backgroundColor: isRunning ? theme.chipBg : theme.accentPrimary },
                ]}
                onPress={handleRunAction}
                disabled={isRunning}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Run action test"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                {isRunning ? (
                  <ActivityIndicator size="small" color={theme.textSecondary} />
                ) : (
                  <>
                    <AppIcon name="play" size={15} color={theme.primaryActionText} />
                    <Text style={[styles.executeBtnText, { color: theme.primaryActionText }]}>
                      Execute Action "{selectedAction}"
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Execution Result */}
              {executionResult && (
                <View
                  style={[
                    styles.resultCard,
                    {
                      backgroundColor: executionResult.success
                        ? theme.isDark ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.08)'
                        : theme.isDark ? 'rgba(239, 68, 68, 0.1)' : 'rgba(239, 68, 68, 0.08)',
                      borderColor: executionResult.success ? theme.accentSecondary : theme.accentDanger,
                    },
                  ]}
                >
                  <View style={styles.resultHeader}>
                    <AppIcon
                      name={executionResult.success ? 'check-circle' : 'alert'}
                      size={16}
                      color={executionResult.success ? theme.accentSecondary : theme.accentDanger}
                    />
                    <Text
                      style={[
                        styles.resultStatus,
                        { color: executionResult.success ? theme.accentSecondary : theme.accentDanger },
                      ]}
                    >
                      {executionResult.success ? 'Success' : 'Failed'}
                    </Text>
                  </View>
                  <Text style={[styles.resultMsg, { color: theme.textPrimary }]}>
                    {executionResult.message}
                  </Text>
                  {executionResult.data !== undefined && (
                    <Text style={[styles.resultData, { color: theme.textSecondary }]}>
                      {typeof executionResult.data === 'object'
                        ? JSON.stringify(executionResult.data, null, 2)
                        : String(executionResult.data)}
                    </Text>
                  )}
                </View>
              )}
            </View>

            {/* Bottom Actions */}
            <View style={styles.bottomActions}>
              {hasDedicatedWorkspace && onOpenWorkspace && (
                <TouchableOpacity
                  style={[
                    styles.workspaceBtn,
                    { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                  ]}
                  onPress={() => {
                    onClose();
                    onOpenWorkspace(skill.id);
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Open dedicated workspace view"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <AppIcon name="maximize-2" size={16} color={theme.accentPrimary} />
                  <Text style={[styles.workspaceBtnText, { color: theme.accentPrimary }]}>
                    Open Dedicated Workspace View
                  </Text>
                </TouchableOpacity>
              )}

              {onExecutePrompt && (
                <TouchableOpacity
                  style={[styles.voiceBtn, { backgroundColor: theme.activeTabBg }]}
                  onPress={() => {
                    onClose();
                    onExecutePrompt(`Help me use the ${skill.name} skill.`);
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Ask in Voice Assistant"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <AppIcon name="mic" size={16} color={theme.accentPrimary} />
                  <Text style={[styles.voiceBtnText, { color: theme.accentPrimary }]}>
                    Use with Voice Assistant
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

function getDefaultParamForSkill(skillId: string, action: string): string {
  switch (skillId) {
    case 'calculator':
      return JSON.stringify({ expression: '18% of 4500' }, null, 2);
    case 'translation':
      return JSON.stringify({ text: 'Hello, how are you today?', targetLanguage: 'Spanish' }, null, 2);
    case 'document_summary':
      return JSON.stringify({ content: 'Antigravity is a fast, privacy-first local AI assistant running on device.' }, null, 2);
    case 'writing_assistant':
      return JSON.stringify({ prompt: 'Draft a short polite greeting email to a new team member.' }, null, 2);
    case 'file_search':
      return JSON.stringify({ query: 'report', limit: 5 }, null, 2);
    case 'contacts':
      return JSON.stringify({ name: 'Alice' }, null, 2);
    case 'calendar':
      return JSON.stringify({ title: 'Design Review', time: 'tomorrow at 10am' }, null, 2);
    case 'reminders':
      return JSON.stringify({ title: 'Pick up groceries', dueTime: 'in 2 hours' }, null, 2);
    case 'notes':
      return JSON.stringify({ title: 'Quick Idea', content: 'Explore local vector embeddings.' }, null, 2);
    case 'tasks':
      return JSON.stringify({ title: 'Review pull request', priority: 'high' }, null, 2);
    case 'personal_memory':
      return JSON.stringify({ factText: 'Preferred language is English', category: 'PREFERENCE' }, null, 2);
    case 'meeting_notes':
      return JSON.stringify({ title: 'Sprint Retrospective', transcript: 'Discussed speed enhancements and offline models.\nAction item: Implement real calculator.\nAction item: Run integration tests.' }, null, 2);
    case 'device_commands':
      return JSON.stringify({ action: 'torch', enabled: true }, null, 2);
    case 'notifications':
      return JSON.stringify({ action: 'post', title: 'Kyvanta Alert', body: 'Test notification from AI Skills Hub' }, null, 2);
    case 'phone':
      return JSON.stringify({ phoneNumber: '+1234567890' }, null, 2);
    case 'sms':
      return JSON.stringify({ phoneNumber: '+1234567890', message: 'Hello from local AI!' }, null, 2);
    case 'whatsapp':
      return JSON.stringify({ contact: '+1234567890', message: 'Hi there!' }, null, 2);
    case 'email':
      return JSON.stringify({ to: 'team@example.com', subject: 'Project Update', body: 'Progressing well!' }, null, 2);
    case 'agent_orchestrator':
      return JSON.stringify(
        {
          workflow: 'Budget Plan & Note',
          steps: [
            {
              id: 'step_1',
              skillId: 'calculator',
              action: 'calculate',
              params: { expression: '18% of 4500' },
              dependsOn: [],
            },
            {
              id: 'step_2',
              skillId: 'notes',
              action: 'create',
              params: { title: 'Budget Plan', content: 'Calculation executed: 18% of 4500 = 810' },
              dependsOn: ['step_1'],
            },
          ],
        },
        null,
        2
      );
    default:
      return JSON.stringify({ action }, null, 2);
  }
}

function buildParamFallback(skillId: string, action: string, rawText: string): Record<string, unknown> {
  switch (skillId) {
    case 'calculator':
      return { expression: rawText };
    case 'translation':
      return { text: rawText, targetLanguage: 'Spanish' };
    case 'document_summary':
      return { content: rawText };
    case 'writing_assistant':
      return { prompt: rawText };
    case 'file_search':
      return { query: rawText };
    case 'contacts':
      return { name: rawText };
    case 'reminders':
      return { title: rawText };
    case 'notes':
      return { title: rawText, content: '' };
    case 'tasks':
      return { title: rawText, priority: 'medium' };
    case 'personal_memory':
      return { factText: rawText };
    default:
      return { input: rawText };
  }
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: '85%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150, 150, 150, 0.2)',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  titleWrap: { flex: 1 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  headerBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  tagText: { fontSize: 10, textTransform: 'capitalize' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: { paddingHorizontal: 20, paddingTop: 14 },
  infoCard: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
  },
  infoLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginBottom: 6 },
  infoText: { fontSize: 14, lineHeight: 20 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  healthStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 11, fontWeight: '700' },
  permissionsTitle: { fontSize: 12, marginTop: 8 },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionChipText: { fontSize: 12 },
  paramLabel: { fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 6 },
  paramInput: {
    fontSize: 13,
    minHeight: 70,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 10,
  },
  executeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  executeBtnText: { fontSize: 13, fontWeight: '700' },
  resultCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  resultHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  resultStatus: { fontSize: 12, fontWeight: '700' },
  resultMsg: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  resultData: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 6,
  },
  bottomActions: { gap: 10, marginTop: 6, marginBottom: 16 },
  workspaceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  workspaceBtnText: { fontSize: 13, fontWeight: '700' },
  voiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  voiceBtnText: { fontSize: 13, fontWeight: '700' },
});
