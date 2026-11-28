import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DesignTokens, useTheme } from '../../shared/theme';
import { useSettingsStore } from '../../state/useSettingsStore';
import { ensureAndroidPermissions } from '../../engine/security/AndroidPermissionManager';

export const OnboardingScreen: React.FC = () => {
  const [step, setStep] = useState(1);
  const [permissionStatus, setPermissionStatus] = useState<'not_requested' | 'requesting' | 'granted' | 'denied'>('not_requested');
  const [permissionMessage, setPermissionMessage] = useState<string | null>(null);
  const { setOnboarded } = useSettingsStore();
  const theme = useTheme();

  const handleNext = () => {
    if (step < 5) {
      setStep(step + 1);
    } else {
      setOnboarded(true);
    }
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <View style={styles.progressBar}>
        {[1, 2, 3, 4, 5].map((s) => (
          <View
            key={s}
            style={[styles.progressSegment, { backgroundColor: theme.surfaceElevated }, s <= step && { backgroundColor: theme.accentPrimary }]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {step === 1 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 1 OF 5</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Private by design</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Your chats and memories are stored on this device. You control what the assistant can access.
            </Text>
            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>🔒 Local chat and memory storage</Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>🛡️ Encrypted memory vault</Text>
              <Text style={[styles.cardItem, { color: theme.textPrimary }]}>⚙️ Permissions you can change</Text>
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 2 OF 5</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Voice access</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Hey Agent wake is enabled after microphone permission so you can call the assistant without touching your phone. Android shows its microphone indicator and wake notification; you can turn wake off in Settings. Background availability depends on selecting this app as your Android assistant and the phone’s battery rules.
            </Text>
            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>Microphone permission</Text>
              <Text style={[styles.cardSub, { color: theme.textMuted }]}>Only needed for voice input and wake phrase. Text chat stays available if you skip or deny it.</Text>
              <TouchableOpacity
                style={[styles.permissionButton, { backgroundColor: theme.accentPrimary }]}
                onPress={async () => {
                  setPermissionStatus('requesting');
                  setPermissionMessage(null);
                  try {
                    const result = await ensureAndroidPermissions(['android.permission.RECORD_AUDIO']);
                    setPermissionStatus(result.granted ? 'granted' : 'denied');
                    setPermissionMessage(result.granted
                      ? 'Microphone access granted.'
                      : result.message || 'Microphone access was not granted. Voice features can be enabled later.');
                  } catch (error) {
                    setPermissionStatus('denied');
                    setPermissionMessage(error instanceof Error ? error.message : 'Could not verify microphone permission.');
                  }
                }}
                disabled={permissionStatus === 'requesting'}
                accessibilityRole="button"
                accessibilityLabel="Request microphone permission"
              >
                {permissionStatus === 'requesting'
                  ? <ActivityIndicator size="small" color={theme.primaryActionText} />
                  : <Text style={[styles.permissionButtonText, { color: theme.primaryActionText }]}>
                    {permissionStatus === 'granted' ? 'Microphone allowed' : 'Allow microphone for voice'}
                  </Text>}
              </TouchableOpacity>
              {permissionMessage ? (
                <Text style={[styles.cardSub, { color: permissionStatus === 'denied' ? theme.accentWarning : theme.textSecondary }]}>
                  {permissionMessage}
                </Text>
              ) : null}
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 3 OF 5</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Choose your local model</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Download a model from AI models in Settings. Model size, language support, and recommended phone memory are shown before you choose.
            </Text>
            <View style={[styles.card, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
              <Text style={[styles.cardHighlight, { color: theme.accentSecondary }]}>Runs on this phone after download</Text>
              <Text style={[styles.cardSub, { color: theme.textMuted }]}>You can change or remove optional models in Settings.</Text>
            </View>
          </View>
        )}

        {step === 4 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 4 OF 5</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Wake phrase</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Turn on “Wake phrase: Hey Agent” in General settings. Android shows a microphone notification while it listens. Battery and lock-screen rules can limit background access.
            </Text>
            <View style={[styles.micCircle, { backgroundColor: theme.surface, borderColor: theme.accentPrimary }]}>
              <Text style={styles.micIcon}>🎙️</Text>
              <Text style={[styles.micText, { color: theme.textPrimary }]}>&quot;Hey Agent&quot;</Text>
            </View>
          </View>
        )}

        {step === 5 && (
          <View style={styles.stepContainer}>
            <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 5 OF 5</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>You’re ready to start</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Chat by text or voice. Download a local model to use on-device AI, and manage what the assistant can remember in Memory settings.
            </Text>
            <View style={[styles.cardSuccess, { backgroundColor: theme.activeTabBg, borderColor: theme.cardBorder }]}>
              <Text style={[styles.cardSuccessText, { color: theme.accentPrimary }]}>Chat is ready • local model optional</Text>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.cardBorder }]}>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: theme.accentPrimary }]}
          onPress={handleNext}
          accessibilityRole="button"
          accessibilityLabel={step === 5 ? 'Get Started' : 'Continue setup'}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={[styles.buttonText, { color: theme.primaryActionText }]}>
            {step === 5 ? 'Get Started' : 'Continue'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
    paddingTop: DesignTokens.spacing.md,
  },
  progressBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 6,
    marginBottom: 20,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderRadius: 2,
  },
  progressActive: {
    backgroundColor: DesignTokens.colors.accentPrimary,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  stepContainer: {
    marginTop: 10,
  },
  badge: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: DesignTokens.colors.textPrimary,
    marginBottom: 12,
  },
  body: {
    fontSize: 15,
    color: DesignTokens.colors.textSecondary,
    lineHeight: 22,
    marginBottom: 24,
  },
  card: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 12,
    padding: 18,
    gap: 12,
  },
  cardItem: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  cardHighlight: {
    color: DesignTokens.colors.accentSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  cardSub: {
    color: DesignTokens.colors.textMuted,
    fontSize: 12,
  },
  permissionButton: { minHeight: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  permissionButtonText: { fontSize: 13, fontWeight: '700' },
  micCircle: {
    alignSelf: 'center',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.accentPrimary,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 20,
  },
  micIcon: {
    fontSize: 36,
    marginBottom: 6,
  },
  micText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  cardSuccess: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderColor: DesignTokens.colors.accentSecondary,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
  },
  cardSuccessText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  footer: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: DesignTokens.colors.borderDark,
  },
  button: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    minHeight: 48,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: DesignTokens.colors.textPrimary,
    fontWeight: '800',
    fontSize: 15,
  },
});
