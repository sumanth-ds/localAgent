import React from 'react';
import { View, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useSettingsStore, type ThemeId } from '../../../state/useSettingsStore';
import { useTheme, getTheme, SettingsTypography } from '../../../shared/theme';
import { SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';
import { SettingsPageLayout, SettingsStatusBadge } from './components';

interface AppearanceSettingsScreenProps {
  onBack: () => void;
}

interface ThemeOption {
  id: ThemeId;
  title: string;
  subtitle: string;
  badge?: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'white_blue',
    title: 'White & Blue',
    subtitle: 'Clean White background with Royal & Navy Blue typography',
    badge: 'Light',
  },
  {
    id: 'navy_silver',
    title: 'Navy Blue & Silver',
    subtitle: 'Thin light Navy Blue canvas with Strong Silver typography',
    badge: 'Popular',
  },
  {
    id: 'teal_silver',
    title: 'Teal & Silver',
    subtitle: 'Thin light Oceanic Teal canvas with Strong Silver typography',
    badge: 'Popular',
  },
  {
    id: 'dark',
    title: 'Dark (Obsidian)',
    subtitle: 'Deep charcoal canvas, comfortable in low light',
  },
];

export const AppearanceSettingsScreen: React.FC<AppearanceSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const themeId = useSettingsStore((s) => s.themeId || (s.isDarkMode ? 'dark' : 'light'));
  const setThemeId = useSettingsStore((s) => s.setThemeId);

  return (
    <SettingsPageLayout
      title="Appearance"
      subtitle="Theme mode, contrast & visual layout"
      onBack={onBack}
    >
      {/* Live Preview */}
      <View style={styles.previewWrapper}>
        <Text style={[styles.previewLabel, { color: theme.textMuted }]}>Live Preview</Text>
        <View
          style={[
            styles.previewContainer,
            { backgroundColor: theme.glassBg, borderColor: theme.glassBorder },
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
                { backgroundColor: theme.glassBgSecondary, borderColor: theme.glassBorder },
              ]}
            >
              <Text style={[styles.chipText, { color: theme.accentPrimary }]}>On-Device AI</Text>
            </View>
          </View>

          <View
            style={[
              styles.previewBubbleAssistant,
              { backgroundColor: theme.glassBgSecondary, borderColor: theme.glassBorder },
            ]}
          >
            <Text style={[styles.previewRole, { color: theme.textMuted }]}>ASSISTANT</Text>
            <Text style={[styles.previewText, { color: theme.textPrimary }]}>
              Offline AI active. Your messages remain 100% private.
            </Text>
          </View>

          <View style={[styles.previewBubbleUser, { backgroundColor: theme.accentSoft, borderColor: theme.glassBorder, borderWidth: 1 }]}>
            <Text style={[styles.previewUserText, { color: theme.textPrimary }]}>
              Check memory status.
            </Text>
          </View>
        </View>
      </View>

      {/* Theme Options */}
      <SettingsSection>
        {THEME_OPTIONS.map((option, index) => {
          const isSelected = themeId === option.id;
          const isLast = index === THEME_OPTIONS.length - 1;
          const swatchTheme = getTheme(option.id);

          return (
            <TouchableOpacity
              key={option.id}
              style={styles.themeRow}
              onPress={() => setThemeId(option.id)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`Theme: ${option.title}`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <View style={styles.swatchContainer}>
                <View
                  style={[
                    styles.swatchCircle,
                    { backgroundColor: swatchTheme.background, borderColor: theme.border },
                  ]}
                />
                <View
                  style={[
                    styles.swatchCircleInner,
                    { backgroundColor: swatchTheme.accentPrimary, borderColor: theme.border },
                  ]}
                />
              </View>

              <View style={styles.themeInfo}>
                <View style={styles.titleRow}>
                  <Text style={[styles.themeTitle, { color: theme.textPrimary }]}>
                    {option.title}
                  </Text>
                  {option.badge ? (
                    <SettingsStatusBadge label={option.badge} tone="primary" />
                  ) : null}
                </View>
              </View>

              {isSelected ? (
                <View style={[styles.radioSelected, { backgroundColor: theme.accentPrimary }]}>
                  <AppIcon name="check" size={14} color={theme.primaryActionText} strokeWidth={2.5} />
                </View>
              ) : (
                <View style={[styles.radioUnselected, { borderColor: theme.border }]} />
              )}

              {!isLast && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
            </TouchableOpacity>
          );
        })}
      </SettingsSection>
    </SettingsPageLayout>
  );
};

const styles = StyleSheet.create({
  previewWrapper: {
    marginBottom: 24,
  },
  previewLabel: {
    ...SettingsTypography.sectionHeader,
    marginBottom: 8,
    paddingHorizontal: 8,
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
    ...SettingsTypography.caption,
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
    ...SettingsTypography.chipText,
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
    ...SettingsTypography.segmentedText,
  },
  previewBubbleUser: {
    borderRadius: 12,
    padding: 10,
    alignSelf: 'flex-end',
    maxWidth: '82%',
  },
  previewUserText: {
    ...SettingsTypography.segmentedText,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 58,
    position: 'relative',
  },
  swatchContainer: {
    width: 26,
    height: 26,
    marginRight: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    position: 'absolute',
    left: 0,
    top: 1,
  },
  swatchCircleInner: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1.5,
    position: 'absolute',
    right: 0,
    bottom: 1,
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
    ...SettingsTypography.rowTitle,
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
    left: 56,
    right: 16,
    bottom: 0,
    height: 0.5,
  },
});
