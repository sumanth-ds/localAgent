import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';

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
        actionBadge={isDarkMode ? 'DARK' : 'LIGHT'}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Theme Switch Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>THEME PREFERENCE</Text>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>Dark Mode</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                {isDarkMode ? 'OLED Midnight Dark Theme' : 'Clean High-Contrast Light Theme'}
              </Text>
            </View>
            <Switch
              value={isDarkMode}
              onValueChange={setDarkMode}
              thumbColor={isDarkMode ? theme.accentPrimary : '#FFF'}
              trackColor={{ false: '#CBD5E1', true: theme.activeTabBg }}
            />
          </View>
        </View>

        {/* Theme Cards Selection */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>SELECT PRESET THEME</Text>

          <View style={styles.themePresets}>
            {/* Dark Theme Option */}
            <TouchableOpacity
              style={[
                styles.presetCard,
                { backgroundColor: '#0D0E12', borderColor: isDarkMode ? theme.accentPrimary : '#2D313E' },
                isDarkMode && styles.presetCardActive,
              ]}
              onPress={() => setDarkMode(true)}
              activeOpacity={0.7}
            >
              <Text style={styles.presetEmoji}>🌙</Text>
              <Text style={[styles.presetTitle, { color: '#FFF' }]}>Dark Theme</Text>
              <Text style={[styles.presetSub, { color: '#94A3B8' }]}>OLED Black & Navy</Text>
              {isDarkMode && <Text style={[styles.activePill, { color: '#6366F1' }]}>● Active</Text>}
            </TouchableOpacity>

            {/* Light Theme Option */}
            <TouchableOpacity
              style={[
                styles.presetCard,
                { backgroundColor: '#FFFFFF', borderColor: !isDarkMode ? theme.accentPrimary : '#E2E8F0' },
                !isDarkMode && styles.presetCardActive,
              ]}
              onPress={() => setDarkMode(false)}
              activeOpacity={0.7}
            >
              <Text style={styles.presetEmoji}>☀️</Text>
              <Text style={[styles.presetTitle, { color: '#0F172A' }]}>Light Theme</Text>
              <Text style={[styles.presetSub, { color: '#64748B' }]}>Crisp Slate & White</Text>
              {!isDarkMode && <Text style={[styles.activePill, { color: '#4F46E5' }]}>● Active</Text>}
            </TouchableOpacity>
          </View>
        </View>

        {/* Live UI Preview */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>LIVE COMPONENT PREVIEW</Text>
          <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>
            Demonstrates current typography, elevation, and contrast across agent bubbles:
          </Text>

          {/* User Bubble Preview */}
          <View style={[styles.previewBubbleUser, { backgroundColor: theme.accentPrimary }]}>
            <Text style={styles.previewRoleUser}>YOU</Text>
            <Text style={styles.previewTextUser}>What is the status of my local model?</Text>
          </View>

          {/* Assistant Bubble Preview */}
          <View
            style={[
              styles.previewBubbleAssistant,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.previewRoleAssistant, { color: theme.accentPrimary }]}>AGENT</Text>
            <Text style={[styles.previewTextAssistant, { color: theme.textPrimary }]}>
              All models are initialized locally. Zero cloud egress is guaranteed.
            </Text>
          </View>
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
