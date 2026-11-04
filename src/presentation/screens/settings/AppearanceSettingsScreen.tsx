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
        {/* Live Preview - Keep as special visual element */}
        <View style={styles.previewWrapper}>
          <Text style={[styles.previewLabel, { color: theme.textMuted }]}>Live Preview</Text>
          <View
            style={[
              styles.previewContainer,
              { backgroundColor: theme.surface, borderColor: theme.border },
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
                  { backgroundColor: theme.chipBg, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.chipText, { color: theme.accentPrimary }]}>On-Device AI</Text>
              </View>
            </View>

            {/* Assistant message */}
            <View
              style={[
                styles.previewBubbleAssistant,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.previewRole, { color: theme.textMuted }]}>ASSISTANT</Text>
              <Text style={[styles.previewText, { color: theme.textPrimary }]}>
                Offline AI active. Your messages remain 100% private.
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
                Check memory status.
              </Text>
            </View>
          </View>
        </View>

        {/* Theme Options - Grouped flat design */}
        <SettingsSection>
          {THEME_OPTIONS.map((option, index) => {
            const isSelected = themeId === option.id;
            const isLast = index === THEME_OPTIONS.length - 1;

            return (
              <TouchableOpacity
                key={option.id}
                style={styles.themeRow}
                onPress={() => setThemeId(option.id)}
                activeOpacity={0.7}
              >
                {/* Color Swatch */}
                <View style={styles.swatchContainer}>
                  <View
                    style={[
                      styles.swatchCircle,
                      { backgroundColor: option.bgPreview, borderColor: theme.border },
                    ]}
                  />
                  <View
                    style={[
                      styles.swatchCircleInner,
                      { backgroundColor: option.textPreview, borderColor: theme.border },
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
                          { backgroundColor: theme.activeTabBg },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: theme.accentPrimary }]}>
                          {option.badge}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.themeSubtitle, { color: theme.textMuted }]}>
                    {option.subtitle}
                  </Text>
                </View>

                {/* Selection Checkmark */}
                {isSelected ? (
                  <View
                    style={[
                      styles.radioSelected,
                      { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <AppIcon name="check" size={14} color={theme.primaryActionText} strokeWidth={2.5} />
                  </View>
                ) : (
                  <View
                    style={[
                      styles.radioUnselected,
                      { borderColor: theme.border },
                    ]}
                  />
                )}

                {!isLast && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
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
  previewWrapper: {
    marginBottom: 24,
  },
  previewLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  previewContainer: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 8,
  },
  previewTag: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  previewBubbleAssistant: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    marginBottom: 8,
    alignSelf: 'flex-start',
    maxWidth: '90%',
  },
  previewRole: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  previewText: {
    fontSize: 12,
    lineHeight: 16,
  },
  previewBubbleUser: {
    borderRadius: 12,
    padding: 10,
    alignSelf: 'flex-end',
    maxWidth: '82%',
  },
  previewUserText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 64,
    position: 'relative',
  },
  swatchContainer: {
    width: 38,
    height: 38,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    position: 'absolute',
    left: 0,
    top: 2,
  },
  swatchCircleInner: {
    width: 18,
    height: 18,
    borderRadius: 9,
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
    gap: 6,
  },
  themeTitle: {
    fontSize: 16,
    fontWeight: '400',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  themeSubtitle: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 16,
  },
  radioSelected: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  radioUnselected: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    marginLeft: 10,
  },
  separator: {
    position: 'absolute',
    left: 66,
    right: 16,
    bottom: 0,
    height: 0.5,
  },
});
