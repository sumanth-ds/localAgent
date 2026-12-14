import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView, Switch, Pressable } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { ScreenHeader } from '../../../shared/ui/Layout/ScreenHeader';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { AppButton } from '../../../presentation/components/AppButton';
import { useRoutinesStore, type VoiceRoutine } from '../../../state/useRoutinesStore';
import { runVoiceRoutine } from '../../../engine/agent/RoutineService';
import { triggerHaptic } from '../../../shared/utils/haptics';

export interface RoutinesScreenProps {
  onBack: () => void;
}

export const RoutinesScreen: React.FC<RoutinesScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { routines, hydrate, addRoutine, toggleRoutine, deleteRoutine } = useRoutinesStore();
  const [name, setName] = useState('');
  const [triggerPhrase, setTriggerPhrase] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [runOutput, setRunOutput] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const handleRun = async (routine: VoiceRoutine) => {
    triggerHaptic('medium');
    setRunningId(routine.id);
    setRunOutput(null);
    try {
      const res = await runVoiceRoutine(routine, true);
      setRunOutput(`${routine.name}: ${res.message}`);
    } finally {
      setRunningId(null);
    }
  };

  const handleCreate = () => {
    const cleanName = name.trim();
    const cleanTrigger = triggerPhrase.trim();
    if (!cleanName || !cleanTrigger) return;
    triggerHaptic('medium');
    addRoutine({
      name: cleanName,
      description: `Say "${cleanTrigger}" to run this offline workflow.`,
      triggerPhrase: cleanTrigger,
      enabled: true,
      steps: [
        { id: 'step-reminders', skillId: 'reminders', action: 'list', params: {}, dependsOn: [] },
        ...(noteTitle.trim()
          ? [
              {
                id: 'step-note',
                skillId: 'notes',
                action: 'create',
                params: { title: noteTitle.trim(), content: `Triggered via routine "${cleanName}".` },
                dependsOn: ['step-reminders'],
              },
            ]
          : []),
      ],
    });
    setName('');
    setTriggerPhrase('');
    setNoteTitle('');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Voice Routines"
        subtitle="Multi-step offline DAG automations"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {runOutput ? (
          <GlassSurface style={styles.outputCard}>
            <Text style={[styles.outputLabel, { color: theme.accentPrimary }]}>LAST RUN RESULT</Text>
            <Text style={[styles.outputText, { color: theme.textPrimary }]}>{runOutput}</Text>
          </GlassSurface>
        ) : null}

        {routines.map((routine) => (
          <GlassSurface key={routine.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleWrap}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{routine.name}</Text>
                <Text style={[styles.triggerTag, { color: theme.accentPrimary }]}>
                  “{routine.triggerPhrase}” • {routine.steps.length} step(s)
                </Text>
              </View>
              <Switch
                value={routine.enabled}
                onValueChange={() => toggleRoutine(routine.id)}
                trackColor={{ false: theme.border, true: theme.accentPrimary }}
              />
            </View>
            <Text style={[styles.cardDesc, { color: theme.textSecondary }]}>{routine.description}</Text>
            <View style={styles.cardActions}>
              <View style={styles.runBtnWrap}>
                <AppButton
                  title={runningId === routine.id ? 'Running...' : 'Run Now'}
                  icon="play"
                  onPress={() => void handleRun(routine)}
                  disabled={runningId !== null}
                />
              </View>
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  deleteRoutine(routine.id);
                }}
                style={[styles.deleteBtn, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${routine.name}`}
              >
                <AppIcon name="trash" size={18} color={theme.accentDanger} />
              </Pressable>
            </View>
          </GlassSurface>
        ))}

        <GlassSurface style={styles.createCard}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>New Routine</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Routine name (e.g. Evening Wrap-Up)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
          />
          <TextInput
            value={triggerPhrase}
            onChangeText={setTriggerPhrase}
            placeholder="Voice trigger phrase (e.g. wrap up my day)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
          />
          <TextInput
            value={noteTitle}
            onChangeText={setNoteTitle}
            placeholder="Optional auto-note title"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
          />
          <AppButton
            title="Create Routine"
            icon="plus"
            onPress={handleCreate}
            disabled={!name.trim() || !triggerPhrase.trim()}
          />
        </GlassSurface>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.xxl,
  },
  outputCard: { padding: DesignTokens.spacing.md, gap: DesignTokens.spacing.xs },
  outputLabel: { ...Typography.caption, fontWeight: '700' },
  outputText: { ...Typography.bodySmall, lineHeight: 20 },
  card: { padding: DesignTokens.spacing.md, gap: DesignTokens.spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitleWrap: { flex: 1, gap: 2 },
  cardTitle: { ...Typography.cardTitle },
  triggerTag: { ...Typography.caption, fontWeight: '600' },
  cardDesc: { ...Typography.bodySmall },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: DesignTokens.spacing.sm },
  runBtnWrap: { flex: 1 },
  deleteBtn: {
    width: 44,
    height: 44,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createCard: { padding: DesignTokens.spacing.md, gap: DesignTokens.spacing.sm },
  input: {
    ...Typography.body,
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm,
  },
});
