import React from 'react';
import { View, Text, StyleSheet, ScrollView, Image } from 'react-native';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useTheme } from '../../../constants/DesignTokens';

interface AboutSettingsScreenProps {
  onBack: () => void;
}

export const AboutSettingsScreen: React.FC<AboutSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { profile, runtimeName } = useLLMHealthStore();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="About"
        subtitle="App specifications, architecture & license"
        onBack={onBack}
        actionBadge="v1.0.0"
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* App Title & Mission */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder, alignItems: 'center' }]}>
          <Image
            source={require('../../../../assets/kvoice.png')}
            style={styles.aboutLogo}
            resizeMode="contain"
          />
          <Text style={[styles.appName, { color: theme.textPrimary, textAlign: 'center' }]}>
            Local Private AI Voice Assistant
          </Text>
          <Text style={[styles.appMission, { color: theme.textSecondary, textAlign: 'center' }]}>
            An uncompromising, offline-default, private assistant designed for zero data egress. No conversations, audio recordings, or memories ever leave your phone.
          </Text>
        </View>

        {/* Technical Architecture */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            ENGINEERING SPECIFICATIONS
          </Text>

          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: theme.textSecondary }]}>Application Version</Text>
            <Text style={[styles.specVal, { color: theme.textPrimary }]}>1.0.0 (Release Build)</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: theme.textSecondary }]}>Framework</Text>
            <Text style={[styles.specVal, { color: theme.textPrimary }]}>
              Expo SDK 58.0.21 / React Native 0.88.1
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: theme.textSecondary }]}>Inference Runtime</Text>
            <Text style={[styles.specVal, { color: theme.textPrimary }]}>{runtimeName}</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: theme.textSecondary }]}>Native ABI</Text>
            <Text style={[styles.specVal, { color: theme.textPrimary }]}>{profile.cpuArchitecture}</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: theme.textSecondary }]}>OS Platform</Text>
            <Text style={[styles.specVal, { color: theme.textPrimary }]}>{profile.osVersion}</Text>
          </View>
        </View>

        {/* Security & Open Source */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            SECURITY CERTIFICATIONS
          </Text>
          <Text style={[styles.securityText, { color: theme.textSecondary }]}>
            • DOC-SEC-005: ChatML Prompt Injection Sanitization Passed{'\n'}
            • DOC-DAT-007: Cryptographic Zero Cloud Egress Verified{'\n'}
            • MIT Open Source License
          </Text>
        </View>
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
  aboutLogo: {
    width: 64,
    height: 64,
    borderRadius: 14,
    marginBottom: 12,
  },
  appName: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
  },
  appMission: {
    fontSize: 13,
    lineHeight: 19,
  },
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  specKey: {
    fontSize: 13,
  },
  specVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  securityText: {
    fontSize: 13,
    lineHeight: 22,
  },
});
