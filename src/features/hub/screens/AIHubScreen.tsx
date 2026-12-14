import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { ScreenHeader } from '../../../shared/ui/Layout/ScreenHeader';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppIcon, type IconName } from '../../../shared/ui/Icon/AppIcon';
import { getPlatformCapabilities } from '../../../engine/runtime/PlatformCapabilities';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useModelStore } from '../../../state/useModelStore';
import { triggerHaptic } from '../../../shared/utils/haptics';

export interface AIHubScreenProps {
  onBack: () => void;
  onOpenVoice: () => void;
  onOpenPromptLab: () => void;
  onOpenSkills: () => void;
  onOpenSettings: () => void;
  onOpenAskImage?: () => void;
  onOpenAudioScribe?: () => void;
  onOpenRoutines?: () => void;
  onOpenBriefing?: () => void;
}

interface HubTile {
  id: string;
  title: string;
  subtitle: string;
  icon: IconName;
  onPress: () => void;
}

export const AIHubScreen: React.FC<AIHubScreenProps> = ({
  onBack,
  onOpenVoice,
  onOpenPromptLab,
  onOpenSkills,
  onOpenSettings,
  onOpenAskImage,
  onOpenAudioScribe,
  onOpenRoutines,
  onOpenBriefing,
}) => {
  const theme = useTheme();
  const caps = getPlatformCapabilities({
    multimodalReady: { vision: true, audioScribe: true },
  });
  const activeModelId = useModelStore((s) => s.activeModelId);
  const lastTtftMs = useInferenceTelemetryStore((s) => s.lastTtftMs);
  const lastTokensPerSecond = useInferenceTelemetryStore((s) => s.lastTokensPerSecond);
  const activeBackend = useInferenceTelemetryStore((s) => s.activeBackend);

  const tiles: HubTile[] = [
    {
      id: 'chat',
      title: 'AI Chat',
      subtitle: 'Offline multi-turn chat with Thinking Mode',
      icon: 'chat',
      onPress: onBack,
    },
    ...(caps.nativeVoiceService
      ? [
          {
            id: 'voice',
            title: 'Voice Assistant',
            subtitle: 'Low-latency duplex voice & barge-in',
            icon: 'mic' as IconName,
            onPress: onOpenVoice,
          },
        ]
      : []),
    ...(caps.localInference
      ? [
          {
            id: 'prompt-lab',
            title: 'Prompt Lab',
            subtitle: 'Tune temperature, top-k, top-p & system prompt',
            icon: 'sliders' as IconName,
            onPress: onOpenPromptLab,
          },
        ]
      : []),
    {
      id: 'skills',
      title: 'Agent Skills',
      subtitle: 'On-device tools & automation actions',
      icon: 'sparkles',
      onPress: onOpenSkills,
    },
    {
      id: 'routines',
      title: 'Voice Routines',
      subtitle: 'Multi-step offline automations',
      icon: 'zap' as IconName,
      onPress: onOpenRoutines ?? onOpenSkills,
    },
    {
      id: 'daily-briefing',
      title: 'Daily Briefing',
      subtitle: 'Offline agenda & notification digest',
      icon: 'clock' as IconName,
      onPress: onOpenBriefing ?? onBack,
    },
    ...(caps.multimodalVision
      ? [
          {
            id: 'ask-image',
            title: 'Ask Image',
            subtitle: 'Offline visual OCR & Q&A',
            icon: 'maximize' as IconName,
            onPress: onOpenAskImage ?? onBack,
          },
        ]
      : []),
    ...(caps.audioScribe
      ? [
          {
            id: 'audio-scribe',
            title: 'Audio Scribe',
            subtitle: 'Offline transcription & notes',
            icon: 'volume' as IconName,
            onPress: onOpenAudioScribe ?? onOpenVoice,
          },
        ]
      : []),
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="AI Hub" subtitle="On-device capabilities & benchmarks" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <GlassSurface style={styles.benchmarkCard}>
          <View style={styles.benchmarkHeader}>
            <AppIcon name="cpu" size={18} color={theme.accentPrimary} />
            <Text style={[styles.benchmarkTitle, { color: theme.textPrimary }]}>
              Hardware Benchmark
            </Text>
          </View>
          <Text style={[styles.benchmarkMeta, { color: theme.textSecondary }]}>
            Model: {activeModelId} • Backend: {activeBackend}
          </Text>
          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={[styles.metricValue, { color: theme.textPrimary }]}>
                {Math.round(lastTtftMs ?? 0)} ms
              </Text>
              <Text style={[styles.metricLabel, { color: theme.textMuted }]}>TTFT</Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={[styles.metricValue, { color: theme.textPrimary }]}>
                {(lastTokensPerSecond ?? 0).toFixed(1)} tok/s
              </Text>
              <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Decode Speed</Text>
            </View>
          </View>
        </GlassSurface>

        <View style={styles.grid}>
          {tiles.map((tile) => (
            <Pressable
              key={tile.id}
              onPress={() => {
                triggerHaptic('selection');
                tile.onPress();
              }}
              style={styles.tilePressable}
              accessibilityRole="button"
              accessibilityLabel={tile.title}
            >
              <GlassSurface style={styles.tileCard}>
                <View style={[styles.iconBadge, { backgroundColor: theme.accentSoft }]}>
                  <AppIcon name={tile.icon} size={20} color={theme.accentPrimary} />
                </View>
                <Text style={[styles.tileTitle, { color: theme.textPrimary }]}>{tile.title}</Text>
                <Text style={[styles.tileSubtitle, { color: theme.textSecondary }]}>
                  {tile.subtitle}
                </Text>
              </GlassSurface>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() => {
            triggerHaptic('selection');
            onOpenSettings();
          }}
          accessibilityRole="button"
          accessibilityLabel="Open model management in settings"
        >
          <GlassSurface style={styles.settingsLink}>
            <Text style={[styles.tileTitle, { color: theme.textPrimary }]}>
              Models & Diagnostics
            </Text>
            <AppIcon name="chevron-right" size={18} color={theme.textMuted} />
          </GlassSurface>
        </Pressable>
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
  benchmarkCard: {
    padding: DesignTokens.spacing.md,
  },
  benchmarkHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs + 2,
    marginBottom: DesignTokens.spacing.xs,
  },
  benchmarkTitle: {
    ...Typography.cardTitle,
  },
  benchmarkMeta: {
    ...Typography.bodySmall,
    marginBottom: DesignTokens.spacing.md,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: DesignTokens.spacing.md,
  },
  metricBox: {
    flex: 1,
  },
  metricValue: {
    ...Typography.heading,
    fontWeight: '700',
  },
  metricLabel: {
    ...Typography.caption,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.sm + 4,
  },
  tilePressable: {
    width: '48%',
    minHeight: 120,
  },
  tileCard: {
    flex: 1,
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.xs + 2,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    ...Typography.cardTitle,
  },
  tileSubtitle: {
    ...Typography.caption,
    lineHeight: 16,
  },
  settingsLink: {
    padding: DesignTokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
  },
});
