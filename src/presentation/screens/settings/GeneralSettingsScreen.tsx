import React from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useTheme } from '../../../constants/DesignTokens';
import ExpoVoiceService from '../../../../modules/expo-voice-service/src';

interface GeneralSettingsScreenProps {
  onBack: () => void;
}

export const GeneralSettingsScreen: React.FC<GeneralSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const {
    config,
    updateConfig,
    audioFeedbackEnabled,
    setAudioFeedback,
    setOnboarded,
  } = useSettingsStore();

  const { clearAll: clearMemories } = useMemoryStore();
  const { clearLogs } = usePrivacyAuditStore();
  const [isDefaultAssistant, setIsDefaultAssistant] = React.useState(false);

  React.useEffect(() => {
    const refresh = () => setIsDefaultAssistant(ExpoVoiceService?.isDefaultVoiceAssistant?.() || false);
    refresh();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, []);

  const chooseSystemAssistant = async () => {
    const opened = await ExpoVoiceService?.openVoiceAssistantSettings?.();
    if (!opened) Alert.alert('Assistant settings unavailable', 'This Android version does not expose voice assistant selection.');
  };

  const handleResetData = () => {
    Alert.alert(
      'Reset Local Data',
      'This will erase local conversation memory and privacy logs on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            await clearMemories();
            clearLogs();
            Alert.alert('Reset Complete', 'Local memory and logs have been cleared.');
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="General"
        subtitle="App behavior, voice feedback & system policies"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Core System Policy */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>CORE POLICIES</Text>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>Zero-Egress Firewall</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                Hardware guarantee: blocks all outbound socket and HTTP connections
              </Text>
            </View>
            <Switch
              value={config.zeroEgressStrict}
              onValueChange={(val) => updateConfig({ zeroEgressStrict: val })}
              thumbColor={config.zeroEgressStrict ? theme.accentPrimary : '#666'}
              trackColor={{ false: '#333', true: theme.activeTabBg }}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>Spoken TTS Audio Feedback</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                Synthesize assistant responses through on-device text-to-speech
              </Text>
            </View>
            <Switch
              value={audioFeedbackEnabled}
              onValueChange={setAudioFeedback}
              thumbColor={audioFeedbackEnabled ? theme.accentPrimary : '#666'}
              trackColor={{ false: '#333', true: theme.activeTabBg }}
            />
          </View>
        </View>

        {/* Voice Trigger Settings */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>VOICE WAKE-UP</Text>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>Wake-Word Detection</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                In-app phrase listening is a single, user-enabled session while the Voice screen is open. It stops after one match or timeout.
              </Text>
            </View>
            <Switch
              value={config.wakeWordEnabled}
              onValueChange={(val) => updateConfig({ wakeWordEnabled: val })}
              thumbColor={config.wakeWordEnabled ? theme.accentPrimary : '#666'}
              trackColor={{ false: '#333', true: theme.activeTabBg }}
            />
          </View>

          <Text style={[styles.rowSubtitle, { color: theme.textMuted, marginTop: -8, marginBottom: 14 }]}>
            This is not a low-power hotword detector and does not listen in the background or while locked. The microphone is released after each attempt.
          </Text>

          {Platform.OS === 'android' && (
            <View style={[styles.assistantCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>Android system assistant</Text>
                <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                  {isDefaultAssistant
                    ? 'Selected as your system assistant. Use Android’s supported assistant gesture or wake method.'
                    : 'Choose this app as the default assistant to enable Android-managed assistant invocation.'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.assistantButton, { backgroundColor: theme.accentPrimary }]}
                onPress={chooseSystemAssistant}
                accessibilityRole="button"
              >
                <Text style={styles.assistantButtonText}>{isDefaultAssistant ? 'Manage' : 'Set up'}</Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={[styles.rowSubtitle, { color: theme.textMuted, marginTop: 10 }]}>
            Android may support assistant use from the lock screen after you select a default assistant. A custom “Hey Agent” phrase requires a wake-word model or device/OEM support; this app does not claim that capability yet.
          </Text>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>Sensitivity</Text>
            <Text style={[styles.infoValue, { color: theme.textPrimary }]}>
              {Math.round(config.wakeWordSensitivity * 100)}% (Balanced)
            </Text>
          </View>
        </View>

        {/* App Maintenance */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>APP SETUP & RESET</Text>

          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            onPress={() => setOnboarded(false)}
            activeOpacity={0.7}
          >
            <Text style={[styles.actionBtnText, { color: theme.accentPrimary }]}>
              🚀 Re-launch Onboarding & Hardware Setup
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.dangerBtn, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}
            onPress={handleResetData}
            activeOpacity={0.7}
          >
            <Text style={styles.dangerBtnText}>
              🗑️ Erase Local Memory & Logs
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.footerText, { color: theme.textMuted }]}>
          Local Private AI Voice Assistant • Offline-Default Architecture
        </Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 13,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  assistantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
  },
  assistantButton: {
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  assistantButtonText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  actionBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dangerBtn: {
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '700',
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 8,
  },
});
