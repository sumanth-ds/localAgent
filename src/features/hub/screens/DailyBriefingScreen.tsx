import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { ScreenHeader } from '../../../shared/ui/Layout/ScreenHeader';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { AppButton } from '../../../presentation/components/AppButton';
import {
  generateDailyBriefing,
  type DailyBriefingReport,
} from '../../../engine/agent/DailyBriefingService';
import { triggerHaptic } from '../../../shared/utils/haptics';

export interface DailyBriefingScreenProps {
  onBack: () => void;
  onAskInChat: (prompt: string) => void;
}

export const DailyBriefingScreen: React.FC<DailyBriefingScreenProps> = ({
  onBack,
  onAskInChat,
}) => {
  const theme = useTheme();
  const [report, setReport] = useState<DailyBriefingReport | null>(null);

  const loadBriefing = async () => {
    const next = await generateDailyBriefing();
    setReport(next);
  };

  useEffect(() => {
    void loadBriefing();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Daily Briefing"
        subtitle="100% offline agenda & notification digest"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {report ? (
          <>
            <GlassSurface style={styles.heroCard}>
              <View style={styles.heroRow}>
                <AppIcon name="clock" size={22} color={theme.accentPrimary} />
                <View style={styles.heroTextWrap}>
                  <Text style={[styles.greeting, { color: theme.textPrimary }]}>
                    {report.greeting}
                  </Text>
                  <Text style={[styles.dateLabel, { color: theme.textSecondary }]}>
                    {report.dateLabel}
                  </Text>
                </View>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>
                    {report.upcomingEvents.length}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textMuted }]}>Events</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>
                    {report.dueReminders.length}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textMuted }]}>Reminders</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>
                    {report.notesCount}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textMuted }]}>Notes</Text>
                </View>
              </View>
            </GlassSurface>

            <GlassSurface style={styles.digestCard}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>OFFLINE DIGEST</Text>
              <Text style={[styles.digestText, { color: theme.textPrimary }]}>
                {report.summaryText}
              </Text>
            </GlassSurface>

            <View style={styles.btnRow}>
              <View style={styles.halfBtn}>
                <AppButton
                  title="Refresh"
                  icon="refresh"
                  variant="secondary"
                  onPress={() => {
                    triggerHaptic('selection');
                    void loadBriefing();
                  }}
                />
              </View>
              <View style={styles.halfBtn}>
                <AppButton
                  title="AI Plan My Day"
                  icon="sparkles"
                  onPress={() => {
                    triggerHaptic('medium');
                    onAskInChat(
                      `Based on my offline daily briefing below, suggest a prioritized plan for today:\n\n${report.summaryText}`
                    );
                  }}
                />
              </View>
            </View>
          </>
        ) : null}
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
  heroCard: { padding: DesignTokens.spacing.md, gap: DesignTokens.spacing.md },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: DesignTokens.spacing.sm },
  heroTextWrap: { flex: 1 },
  greeting: { ...Typography.heading, fontWeight: '700' },
  dateLabel: { ...Typography.bodySmall },
  statsRow: { flexDirection: 'row', gap: DesignTokens.spacing.md },
  statBox: { flex: 1 },
  statValue: { ...Typography.heading, fontWeight: '700' },
  statLabel: { ...Typography.caption },
  digestCard: { padding: DesignTokens.spacing.md, gap: DesignTokens.spacing.xs },
  sectionLabel: { ...Typography.caption, fontWeight: '700' },
  digestText: { ...Typography.body, lineHeight: 22 },
  btnRow: { flexDirection: 'row', gap: DesignTokens.spacing.sm },
  halfBtn: { flex: 1 },
});
