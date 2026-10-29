import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { DesignTokens } from '../../constants/DesignTokens';
import { useSettingsStore } from '../../state/useSettingsStore';

export const OnboardingScreen: React.FC = () => {
  const [step, setStep] = useState(1);
  const { setOnboarded } = useSettingsStore();

  const handleNext = () => {
    if (step < 5) {
      setStep(step + 1);
    } else {
      setOnboarded(true);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.progressBar}>
        {[1, 2, 3, 4, 5].map((s) => (
          <View
            key={s}
            style={[styles.progressSegment, s <= step && styles.progressActive]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {step === 1 && (
          <View style={styles.stepContainer}>
            <Text style={styles.badge}>STEP 1 OF 5</Text>
            <Text style={styles.title}>The Privacy Pledge</Text>
            <Text style={styles.body}>
              Your thoughts, speech, and memories never leave this phone.
            </Text>
            <View style={styles.card}>
              <Text style={styles.cardItem}>🔒 100% Offline Core Intelligence</Text>
              <Text style={styles.cardItem}>🚫 0 Bytes Telemetry / Cloud Egress</Text>
              <Text style={styles.cardItem}>🛡️ Hardware Keystore Encryption</Text>
              <Text style={styles.cardItem}>🗑️ Single-Click Cryptographic Shredding</Text>
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.stepContainer}>
            <Text style={styles.badge}>STEP 2 OF 5</Text>
            <Text style={styles.title}>Audio & Microphone Access</Text>
            <Text style={styles.body}>
              The assistant processes voice locally using on-device Whisper speech recognition. Audio is held in volatile RAM only and never saved to storage.
            </Text>
            <View style={styles.card}>
              <Text style={styles.cardHighlight}>Permission: RECORD_AUDIO</Text>
              <Text style={styles.cardSub}>Required strictly for hands-free local speech-to-text.</Text>
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.stepContainer}>
            <Text style={styles.badge}>STEP 3 OF 5</Text>
            <Text style={styles.title}>Local Model Engine</Text>
            <Text style={styles.body}>
              We bundle Qwen 2.5 0.5B Instruct quantized in Q4_K_M (~392 MB), offering sub-second reasoning and low battery consumption.
            </Text>
            <View style={styles.card}>
              <Text style={styles.cardHighlight}>Default Model: Qwen 2.5 0.5B Instruct</Text>
              <Text style={styles.cardSub}>Verified SHA-256 integrity • 4 ARM NEON threads</Text>
            </View>
          </View>
        )}

        {step === 4 && (
          <View style={styles.stepContainer}>
            <Text style={styles.badge}>STEP 4 OF 5</Text>
            <Text style={styles.title}>Wake-Word Calibration</Text>
            <Text style={styles.body}>
              Say &quot;Hey Agent&quot; naturally to calibrate acoustic detection to your voice profile.
            </Text>
            <View style={styles.micCircle}>
              <Text style={styles.micIcon}>🎙️</Text>
              <Text style={styles.micText}>&quot;Hey Agent&quot;</Text>
            </View>
          </View>
        )}

        {step === 5 && (
          <View style={styles.stepContainer}>
            <Text style={styles.badge}>STEP 5 OF 5</Text>
            <Text style={styles.title}>Ready for Offline Assistance</Text>
            <Text style={styles.body}>
              Setup complete. You can now interact with your local agent using voice or text, set alarms, take private notes, and store memories.
            </Text>
            <View style={styles.cardSuccess}>
              <Text style={styles.cardSuccessText}>✅ Local AI Engine Ready</Text>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.button} onPress={handleNext}>
          <Text style={styles.buttonText}>{step === 5 ? 'Get Started' : 'Continue'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
    paddingTop: 50,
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
    backgroundColor: '#064E3B',
    borderColor: '#059669',
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
  },
  cardSuccessText: {
    color: '#A7F3D0',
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
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
});
