import React from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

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
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="About this app">
          <SettingsRow icon="info" title="Local Private AI Voice Assistant" description="A private assistant that processes prompts with an on-device model." last />
        </SettingsSection>
        <SettingsSection title="App details">
          <SettingsRow title="Version" value="1.0.0" />
          <SettingsRow title="Framework" value="Expo SDK 58" />
          <SettingsRow title="AI runtime" value={runtimeName} />
          <SettingsRow title="Device architecture" value={profile.cpuArchitecture} />
          <SettingsRow title="Operating system" value={profile.osVersion} last />
        </SettingsSection>
        <SettingsSection title="Privacy and license">
          <SettingsRow icon="shield" title="Local processing" description="Chat and memory are designed to stay on this device." />
          <SettingsRow icon="info" title="Open-source license" value="MIT" last />
        </SettingsSection>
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
