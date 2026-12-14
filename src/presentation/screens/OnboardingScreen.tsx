import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DesignTokens, useTheme } from '../../shared/theme';
import { useSettingsStore } from '../../state/useSettingsStore';
import { KVoiceOrb } from '../components/KVoiceOrb';
import {
  SetupPermissionManager,
  type CapabilityStatus,
  type FeatureReadinessMatrix,
  type SetupCapabilityId,
  type SetupCapabilityItem,
} from '../../engine/security/SetupPermissionManager';
import { SpeechModelCatalog } from '../../speech/models/SpeechModelCatalog';
import { speechModelDownloader } from '../../speech/models/SpeechModelDownloader';
import { SpeechModelInstaller } from '../../speech/models/SpeechModelInstaller';
import { ensureTempDir } from '../../speech/models/SpeechModelStorage';
import { OnboardingModelStep } from '../components/OnboardingModelStep';

const TOTAL_STEPS = 6;

function statusBadgeLabel(status: CapabilityStatus): string {
  switch (status) {
    case 'granted':
      return 'Enabled';
    case 'not_applicable':
      return 'Not Needed';
    case 'permanently_denied':
      return 'Blocked';
    case 'denied':
    case 'not_configured':
    default:
      return 'Not Enabled';
  }
}

function formatBytesMb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export const OnboardingScreen: React.FC = () => {
  const theme = useTheme();
  const setupStep = useSettingsStore((s) => s.setupStep);
  const setSetupStep = useSettingsStore((s) => s.setSetupStep);
  const setOnboarded = useSettingsStore((s) => s.setOnboarded);
  const selectedInsertionMethod = useSettingsStore((s) => s.selectedInsertionMethod);
  const setSelectedInsertionMethod = useSettingsStore((s) => s.setSelectedInsertionMethod);
  const recordPermissionCheck = useSettingsStore((s) => s.recordPermissionCheck);

  const [step, setStep] = useState(() => Math.min(TOTAL_STEPS, Math.max(1, setupStep || 1)));
  const [capabilities, setCapabilities] = useState<SetupCapabilityItem[]>([]);
  const [readiness, setReadiness] = useState<FeatureReadinessMatrix>({
    floatingAssistant: false,
    voiceRecording: false,
    activeRecordingNotification: true,
    accessibilityInsertion: false,
    imeInsertion: false,
    offlineTranscription: false,
    backgroundPersistence: false,
  });
  const [busyId, setBusyId] = useState<SetupCapabilityId | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const [downloadPct, setDownloadPct] = useState(0);
  const [downloadState, setDownloadState] = useState<'idle' | 'downloading' | 'verifying' | 'ready' | 'error'>('idle');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [llmModelReady, setLlmModelReady] = useState(false);

  const recommendedModel = useMemo(() => {
    const catalog = new SpeechModelCatalog();
    const all = catalog.getAll();
    return all[0] ?? null;
  }, []);

  const refreshCapabilities = useCallback(async () => {
    const manager = SetupPermissionManager.getInstance();
    const result = await manager.checkAllCapabilities();
    setCapabilities(result.capabilities);
    setReadiness(result.readiness);
    if (result.readiness.offlineTranscription) {
      setDownloadState('ready');
    }
    recordPermissionCheck('all');
  }, [recordPermissionCheck]);

  useEffect(() => {
    void refreshCapabilities();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshCapabilities();
      }
    });
    return () => sub.remove();
  }, [refreshCapabilities]);

  const goToStep = (next: number) => {
    const clamped = Math.min(TOTAL_STEPS, Math.max(1, next));
    setStep(clamped);
    setSetupStep(clamped);
    setStatusFeedback(null);
  };

  const handleCapabilityAction = async (item: SetupCapabilityItem) => {
    if (item.status === 'granted' || item.status === 'not_applicable') {
      return;
    }
    setBusyId(item.id);
    setStatusFeedback(null);
    try {
      const manager = SetupPermissionManager.getInstance();
      await manager.requestCapability(item.id);
      await refreshCapabilities();
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'Could not open permission prompt.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadModel = async () => {
    if (!recommendedModel || downloadState === 'downloading' || downloadState === 'verifying') {
      return;
    }
    setDownloadError(null);
    setDownloadState('downloading');
    setDownloadPct(0);
    try {
      const tempDir = await ensureTempDir(recommendedModel.id);
      await speechModelDownloader.download(
        recommendedModel.id,
        recommendedModel.files,
        tempDir,
        (progress) => {
          setDownloadPct(Math.round(progress.percentage));
        }
      );
      setDownloadState('verifying');
      const installer = new SpeechModelInstaller();
      await installer.install(
        recommendedModel.id,
        '1.0.0',
        tempDir,
        recommendedModel.files.map((f) => ({ name: f.name, sha256: f.sha256 }))
      );
      setDownloadPct(100);
      setDownloadState('ready');
      await refreshCapabilities();
    } catch (err) {
      setDownloadState('error');
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'Download interrupted. You can retry now or download later in Settings.'
      );
    }
  };

  const handleTestAssistant = async () => {
    setStatusFeedback(null);
    try {
      const ok = await SetupPermissionManager.getInstance().testGlobalAssistant();
      setStatusFeedback(
        ok
          ? 'Global Assistant Orb activated. Speak a command or question!'
          : 'Enable Floating Assistant and Microphone first to test the orb.'
      );
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'Could not test Global Assistant.');
    }
  };

  const handleFinishSetup = async () => {
    await SetupPermissionManager.getInstance().activateGlobalAssistantIfReady();
    setOnboarded(true);
  };

  const modelSizeMb = useMemo(() => {
    if (!recommendedModel) return 0;
    return recommendedModel.files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);
  }, [recommendedModel]);

  const essentialsReady = readiness.floatingAssistant && readiness.voiceRecording;
  const isContinueBlocked = step === 4 && !llmModelReady;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <View style={styles.progressBar}>
        {[1, 2, 3, 4, 5, 6].map((s) => (
          <View
            key={s}
            style={[
              styles.progressSegment,
              { backgroundColor: theme.surfaceElevated },
              s <= step && { backgroundColor: theme.accentPrimary },
            ]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {step === 1 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 1 OF 6</Text>
            <View style={styles.orbWrap}>
              <KVoiceOrb state="idle" size={112} audioLevel={0} />
            </View>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Meet Kyvanta – Your AI Assistant Everywhere.
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Access your AI assistant from anywhere on your Android device. Use voice commands, dictate text, and interact with your assistant through a floating interface.
            </Text>
            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>
                Floating Global Assistant
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Ask questions, run device actions, and automate steps over any app without switching screens.
              </Text>
              <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>
                Offline Speech &amp; Local Privacy
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Optional on-device speech recognition works offline once a speech model is installed.
              </Text>
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 2 OF 6</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>How Kyvanta Works</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Tap the floating orb in any app, speak naturally, and let Kyvanta handle the rest.
            </Text>

            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                1. Enable the floating assistant in Setup.
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                2. Open any supported app (WhatsApp, Chrome, Home).
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                3. Tap the glowing Global Assistant Orb.
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                4. Speak your command or question.
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                5. Kyvanta executes the action and speaks back.
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder, marginTop: 14 }]}>
              <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>
                Three Ways to Interact
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                • Global Assistant Orb: Hands-free commands, Q&amp;A, and UI automation with no transcript clutter.
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                • Dictation Mic: Appears on text inputs to transcribe speech directly into your message.
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                • Chat Workspace: Full multi-turn text and voice conversations inside Kyvanta.
              </Text>
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 3 OF 6</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Initial Setup Checklist</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Grant only the capabilities you want to use. Optional permissions can be skipped and enabled later in Settings.
            </Text>

            <View style={styles.checklist}>
              {capabilities.map((item) => {
                const isDone = item.status === 'granted' || item.status === 'not_applicable';
                const badgeColor = isDone
                  ? theme.accentSecondary
                  : item.status === 'permanently_denied'
                    ? theme.accentWarning
                    : theme.textMuted;

                return (
                  <View
                    key={item.id}
                    style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}
                  >
                    <View style={styles.cardHeaderRow}>
                      <Text style={[styles.cardHighlight, { color: theme.textPrimary, flex: 1 }]}>
                        {item.name}
                      </Text>
                      <View style={[styles.statusPill, { borderColor: badgeColor }]}>
                        <Text style={[styles.statusPillText, { color: badgeColor }]}>
                          {statusBadgeLabel(item.status)}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.cardSub, { color: theme.textSecondary }]}>{item.purpose}</Text>
                    <Text style={[styles.dependencyText, { color: theme.accentPrimary }]}>
                      Enables: {item.dependsOnFeature}
                    </Text>

                    {item.disclosure ? (
                      <Text style={[styles.disclosureText, { color: theme.textMuted }]}>
                        {item.disclosure}
                      </Text>
                    ) : null}

                    {item.id === 'accessibility' ? (
                      <View style={styles.methodRow}>
                        <TouchableOpacity
                          style={[
                            styles.methodChip,
                            {
                              borderColor:
                                selectedInsertionMethod === 'accessibility'
                                  ? theme.accentPrimary
                                  : theme.glassBorder,
                              backgroundColor:
                                selectedInsertionMethod === 'accessibility'
                                  ? theme.activeTabBg
                                  : theme.surfaceElevated,
                            },
                          ]}
                          onPress={() => setSelectedInsertionMethod('accessibility')}
                          accessibilityRole="button"
                          accessibilityLabel="Select Accessibility text insertion"
                        >
                          <Text style={[styles.methodChipText, { color: theme.textPrimary }]}>
                            Accessibility (Recommended)
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.methodChip,
                            {
                              borderColor:
                                selectedInsertionMethod === 'ime'
                                  ? theme.accentPrimary
                                  : theme.glassBorder,
                              backgroundColor:
                                selectedInsertionMethod === 'ime'
                                  ? theme.activeTabBg
                                  : theme.surfaceElevated,
                            },
                          ]}
                          onPress={() => setSelectedInsertionMethod('ime')}
                          accessibilityRole="button"
                          accessibilityLabel="Select Kyvanta Keyboard text insertion"
                        >
                          <Text style={[styles.methodChipText, { color: theme.textPrimary }]}>
                            Kyvanta Keyboard
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    <TouchableOpacity
                      style={[
                        styles.permissionButton,
                        {
                          backgroundColor: isDone ? theme.surfaceElevated : theme.accentPrimary,
                        },
                      ]}
                      onPress={() => void handleCapabilityAction(item)}
                      disabled={isDone || busyId === item.id}
                      accessibilityRole="button"
                      accessibilityLabel={item.actionLabel}
                    >
                      {busyId === item.id ? (
                        <ActivityIndicator size="small" color={theme.primaryActionText} />
                      ) : (
                        <Text
                          style={[
                            styles.permissionButtonText,
                            { color: isDone ? theme.textSecondary : theme.primaryActionText },
                          ]}
                        >
                          {item.actionLabel}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>

            {statusFeedback ? (
              <Text style={[styles.feedbackText, { color: theme.accentWarning }]}>{statusFeedback}</Text>
            ) : null}
          </View>
        )}

        {step === 4 && <OnboardingModelStep onReadyChange={setLlmModelReady} />}

        {step === 5 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 5 OF 6</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Offline Speech Model</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Download an on-device speech model once for fully offline transcription. Internet is only needed for this initial download.
            </Text>

            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>
                {recommendedModel ? recommendedModel.displayName : 'Offline Speech Model'}
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Size: {recommendedModel ? formatBytesMb(modelSizeMb) : 'Optional'} • Stored in app-private storage with SHA-256 verification.
              </Text>

              {downloadState === 'downloading' || downloadState === 'verifying' ? (
                <View style={styles.progressWrap}>
                  <View style={[styles.progressTrack, { backgroundColor: theme.surfaceElevated }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { backgroundColor: theme.accentPrimary, width: `${downloadPct}%` },
                      ]}
                    />
                  </View>
                  <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                    {downloadState === 'verifying'
                      ? 'Verifying checksum...'
                      : `Downloading... ${downloadPct}%`}
                  </Text>
                </View>
              ) : null}

              {downloadState === 'ready' ? (
                <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>
                  Offline speech model installed and verified.
                </Text>
              ) : (
                <TouchableOpacity
                  style={[styles.permissionButton, { backgroundColor: theme.accentPrimary }]}
                  onPress={() => void handleDownloadModel()}
                  disabled={!recommendedModel || downloadState === 'downloading' || downloadState === 'verifying'}
                  accessibilityRole="button"
                  accessibilityLabel="Download Speech Model"
                >
                  <Text style={[styles.permissionButtonText, { color: theme.primaryActionText }]}>
                    {downloadState === 'error' ? 'Retry Model Download' : 'Download Speech Model'}
                  </Text>
                </TouchableOpacity>
              )}

              {downloadError ? (
                <Text style={[styles.feedbackText, { color: theme.accentWarning }]}>{downloadError}</Text>
              ) : null}
            </View>
          </View>
        )}

        {step === 6 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 6 OF 6</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              {essentialsReady ? 'Kyvanta is ready!' : 'Setup Summary'}
            </Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              {essentialsReady
                ? 'Your Global Assistant Orb and Voice Interaction are ready to use across your Android apps.'
                : 'Essential permissions for the floating orb are still pending. You can finish now and configure them anytime in Settings.'}
            </Text>

            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • On-Device AI Model: {llmModelReady ? 'Ready' : 'Download required'}
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • Floating Assistant: {readiness.floatingAssistant ? 'Ready' : 'Not enabled'}
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • Voice Interaction: {readiness.voiceRecording ? 'Ready' : 'Microphone not granted'}
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • Recording Notification: {readiness.activeRecordingNotification ? 'Ready' : 'Not granted'}
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • Text Insertion / UI Automation:{' '}
                {readiness.accessibilityInsertion
                  ? 'Accessibility Ready'
                  : readiness.imeInsertion
                    ? 'Keyboard Ready'
                    : 'Not configured'}
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • Offline STT Model: {readiness.offlineTranscription ? 'Ready' : 'Skipped (Download later)'}
              </Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>
                • Background When Closed: {readiness.backgroundPersistence ? 'Unrestricted' : 'Battery restricted'}
              </Text>
            </View>

            {essentialsReady ? (
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: theme.accentPrimary }]}
                onPress={() => void handleTestAssistant()}
                accessibilityRole="button"
                accessibilityLabel="Test Assistant"
              >
                <Text style={[styles.secondaryButtonText, { color: theme.accentPrimary }]}>
                  Test Assistant
                </Text>
              </TouchableOpacity>
            ) : null}

            {statusFeedback ? (
              <Text style={[styles.feedbackText, { color: theme.accentSecondary }]}>{statusFeedback}</Text>
            ) : null}
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.cardBorder }]}>
        {isContinueBlocked ? (
          <Text style={[styles.mandatoryHint, { color: theme.accentWarning }]}>
            Download at least one AI model above to continue.
          </Text>
        ) : null}
        <View style={styles.footerRow}>
          {step > 1 ? (
            <TouchableOpacity
              style={[styles.backButton, { borderColor: theme.glassBorder }]}
              onPress={() => goToStep(step - 1)}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Text style={[styles.backButtonText, { color: theme.textSecondary }]}>Back</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[
              styles.button,
              {
                backgroundColor: isContinueBlocked ? theme.surfaceElevated : theme.accentPrimary,
                flex: 1,
              },
            ]}
            disabled={isContinueBlocked}
            onPress={() => {
              if (step < TOTAL_STEPS) {
                goToStep(step + 1);
              } else {
                void handleFinishSetup();
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={
              step === 1
                ? 'Get Started'
                : step === 5 && downloadState !== 'ready'
                  ? 'Later'
                  : step === TOTAL_STEPS
                    ? 'Finish Setup'
                    : 'Continue setup'
            }
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text
              style={[
                styles.buttonText,
                { color: isContinueBlocked ? theme.textMuted : theme.primaryActionText },
              ]}
            >
              {step === 1
                ? 'Get Started'
                : step === 5 && downloadState !== 'ready'
                  ? 'Skip for Now'
                  : step === TOTAL_STEPS
                    ? 'Finish Setup'
                    : 'Continue'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: DesignTokens.spacing.md,
  },
  progressBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 6,
    marginBottom: 16,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  stepContainer: {
    marginTop: 6,
  },
  orbWrap: {
    alignItems: 'center',
    marginVertical: 14,
  },
  badge: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: {
    fontSize: 25,
    fontWeight: '900',
    marginBottom: 10,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
  },
  checklist: {
    gap: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardItem: {
    fontSize: 14,
    fontWeight: '500',
  },
  cardHighlight: {
    fontSize: 15,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  dependencyText: {
    fontSize: 12,
    fontWeight: '600',
  },
  disclosureText: {
    fontSize: 11,
    lineHeight: 16,
  },
  methodRow: {
    flexDirection: 'row',
    gap: 8,
  },
  methodChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  methodChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  permissionButton: {
    minHeight: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  permissionButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressWrap: {
    gap: 6,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  secondaryButton: {
    marginTop: 14,
    minHeight: 46,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  feedbackText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  footer: {
    padding: 20,
    borderTopWidth: 1,
    gap: 10,
  },
  mandatoryHint: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  backButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  button: {
    minHeight: 48,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontWeight: '800',
    fontSize: 15,
  },
});
