import React from 'react';
import { View, StyleSheet, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

interface AppearanceSettingsScreenProps {
  onBack: () => void;
}

export const AppearanceSettingsScreen: React.FC<AppearanceSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { isDarkMode, setDarkMode } = useSettingsStore();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Appearance"
        subtitle="Theme mode, contrast & visual layout"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Theme">
          <SettingsRow icon="palette" title="Dark" description="Comfortable in low light" value={isDarkMode ? 'Selected' : undefined} onPress={() => setDarkMode(true)} />
          <SettingsRow icon="palette" title="Light" description="Clear in bright spaces" value={!isDarkMode ? 'Selected' : undefined} onPress={() => setDarkMode(false)} last />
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
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  cardExplainer: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  themePresets: {
    flexDirection: 'row',
    gap: 12,
  },
  presetCard: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
  },
  presetCardActive: {
    transform: [{ scale: 1.02 }],
  },
  presetEmoji: {
    fontSize: 28,
    marginBottom: 8,
  },
  presetTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  presetSub: {
    fontSize: 11,
    marginTop: 2,
  },
  activePill: {
    fontSize: 11,
    fontWeight: '800',
    marginTop: 8,
  },
  previewBubbleUser: {
    alignSelf: 'flex-end',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    maxWidth: '85%',
  },
  previewRoleUser: {
    color: '#E0E7FF',
    fontSize: 9,
    fontWeight: '800',
    marginBottom: 2,
  },
  previewTextUser: {
    color: '#FFFFFF',
    fontSize: 13,
  },
  previewBubbleAssistant: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    maxWidth: '85%',
  },
  previewRoleAssistant: {
    fontSize: 9,
    fontWeight: '800',
    marginBottom: 2,
  },
  previewTextAssistant: {
    fontSize: 13,
    lineHeight: 18,
  },
});
