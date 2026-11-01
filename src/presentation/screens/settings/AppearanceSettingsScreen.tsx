import React from 'react';
import { View, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore, type ThemeId } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';

interface AppearanceSettingsScreenProps {
  onBack: () => void;
}

interface ThemeOption {
  id: ThemeId;
  title: string;
  subtitle: string;
  bgPreview: string;
  textPreview: string;
  badge?: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'white_blue',
    title: 'White & Blue',
    subtitle: 'Clean White background with Royal & Navy Blue typography',
    bgPreview: '#FFFFFF',
    textPreview: '#2563EB',
    badge: 'Light',
  },
  {
    id: 'navy_silver',
    title: 'Navy Blue & Silver',
    subtitle: 'Thin light Navy Blue canvas with Strong Silver typography',
    bgPreview: '#131D33',
    textPreview: '#F8FAFC',
    badge: 'Popular',
  },
  {
    id: 'teal_silver',
    title: 'Teal & Silver',
    subtitle: 'Thin light Oceanic Teal canvas with Strong Silver typography',
    bgPreview: '#10272D',
    textPreview: '#F8FAFC',
    badge: 'Popular',
  },
  {
    id: 'dark',
    title: 'Dark (Obsidian)',
    subtitle: 'Deep charcoal canvas, comfortable in low light',
    bgPreview: '#090A0F',
    textPreview: '#94A3B8',
  },
];

export const AppearanceSettingsScreen: React.FC<AppearanceSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const themeId = useSettingsStore((s) => s.themeId || (s.isDarkMode ? 'dark' : 'light'));
  const setThemeId = useSettingsStore((s) => s.setThemeId);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Appearance"
        subtitle="Theme mode, contrast & visual layout"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Interactive Live Preview */}
        <SettingsSection title="Live Preview">
          <View
            style={[
              styles.previewContainer,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.previewHeader}>
              <View style={[styles.statusDot, { backgroundColor: theme.accentSecondary }]} />
              <Text style={[styles.previewTag, { color: theme.textSecondary }]}>
                {THEME_OPTIONS.find((t) => t.id === themeId)?.title}
              </Text>
              <View
                style={[
                  styles.chip,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                ]}
              >
                <Text style={[styles.chipText, { color: theme.activeTabText }]}>On-Device AI</Text>
              </View>
            </View>

            {/* Assistant message */}
            <View
              style={[
                styles.previewBubbleAssistant,
                { backgroundColor: theme.card, borderColor: theme.cardBorder },
              ]}
            >
              <Text style={[styles.previewRole, { color: theme.textMuted }]}>ASSISTANT</Text>
              <Text style={[styles.previewText, { color: theme.textPrimary }]}>
                Offline AI active. Your messages, memory vault, and local models remain 100% private.
              </Text>
            </View>

            {/* User message */}
            <View
              style={[
                styles.previewBubbleUser,
                { backgroundColor: theme.accentPrimary },
              ]}
            >
              <Text style={[styles.previewUserText, { color: theme.primaryActionText }]}>
                Check hardware acceleration and memory status.
              </Text>
            </View>
          </View>
        </SettingsSection>

        {/* Theme Options */}
        <SettingsSection title="Theme Selection">
          {THEME_OPTIONS.map((option, index) => {
            const isSelected = themeId === option.id;
            const isLast = index === THEME_OPTIONS.length - 1;

            return (
              <TouchableOpacity
                key={option.id}
                style={[
                  styles.themeCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: isSelected ? theme.accentPrimary : theme.cardBorder,
                    borderBottomWidth: isLast ? 1 : StyleSheet.hairlineWidth,
                  },
                ]}
                onPress={() => setThemeId(option.id)}
                activeOpacity={0.7}
              >
                {/* Color Swatch Circles */}
                <View style={styles.swatchContainer}>
                  <View
                    style={[
                      styles.swatchCircle,
                      { backgroundColor: option.bgPreview, borderColor: theme.cardBorder },
                    ]}
                  />
                  <View
                    style={[
                      styles.swatchCircleInner,
                      { backgroundColor: option.textPreview, borderColor: theme.cardBorder },
                    ]}
                  />
                </View>

                {/* Details */}
                <View style={styles.themeInfo}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.themeTitle, { color: theme.textPrimary }]}>
                      {option.title}
                    </Text>
                    {option.badge && (
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: theme.isDark ? '#1E3A8A' : '#DBEAFE' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: theme.isDark ? '#93C5FD' : '#1E40AF' },
                          ]}
                        >
                          {option.badge}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.themeSubtitle, { color: theme.textSecondary }]}>
                    {option.subtitle}
                  </Text>
                </View>

                {/* Selection Checkmark */}
                <View style={styles.radioContainer}>
                  {isSelected ? (
                    <View
                      style={[
                        styles.radioSelected,
                        { backgroundColor: theme.accentPrimary, borderColor: theme.accentPrimary },
                      ]}
                    >
                      <AppIcon name="check" size={14} color={theme.primaryActionText} strokeWidth={2.5} />
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.radioUnselected,
                        { borderColor: theme.cardBorder },
                      ]}
                    />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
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
  previewContainer: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  previewTag: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  previewBubbleAssistant: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
    alignSelf: 'flex-start',
    maxWidth: '92%',
  },
  previewRole: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  previewText: {
    fontSize: 13,
    lineHeight: 18,
  },
  previewBubbleUser: {
    borderRadius: 14,
    padding: 12,
    alignSelf: 'flex-end',
    maxWidth: '85%',
  },
  previewUserText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  themeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  swatchContainer: {
    width: 38,
    height: 38,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    position: 'absolute',
    left: 0,
    top: 2,
  },
  swatchCircleInner: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    position: 'absolute',
    right: 0,
    bottom: 2,
  },
  themeInfo: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  themeTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  themeSubtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  radioContainer: {
    marginLeft: 10,
  },
  radioSelected: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioUnselected: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
  },
});
