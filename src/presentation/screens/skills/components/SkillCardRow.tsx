import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, SettingsTypography } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import type { AgentSkill } from '../../../../types/skills';
import { getSkillIcon } from '../types';

interface SkillCardRowProps {
  skill: AgentSkill;
  badgeText?: string;
  isLast?: boolean;
  onPress: () => void;
  onInfoPress?: () => void;
}

export const SkillCardRow: React.FC<SkillCardRowProps> = ({
  skill,
  badgeText,
  isLast = false,
  onPress,
  onInfoPress,
}) => {
  const theme = useTheme();

  return (
    <>
      <TouchableOpacity
        style={styles.rowWrapper}
        onPress={() => {
          triggerHaptic('light');
          onPress();
        }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={skill.name}
      >
        <View style={styles.mainRow}>
          {/* Skill Icon */}
          <View style={[styles.iconBox, { backgroundColor: theme.activeTabBg }]}>
            <AppIcon
              name={getSkillIcon(skill.id)}
              size={20}
              color={theme.accentPrimary}
              strokeWidth={2}
            />
          </View>

          {/* Text Content */}
          <View style={styles.textColumn}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
                {skill.name}
              </Text>
              {skill.securityTier === 2 && (
                <View style={[styles.shieldBadge, { backgroundColor: theme.chipBg }]}>
                  <AppIcon name="shield" size={10} color={theme.accentWarning} />
                </View>
              )}
            </View>
          </View>

          {/* Right badge & icons */}
          <View style={styles.rightContainer}>
            {badgeText ? (
              <View style={[styles.badge, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                <Text style={[styles.badgeText, { color: theme.accentPrimary }]}>{badgeText}</Text>
              </View>
            ) : null}

            {onInfoPress ? (
              <TouchableOpacity
                onPress={() => {
                  triggerHaptic('selection');
                  onInfoPress();
                }}
                style={styles.infoBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Skill details"
              >
                <AppIcon name="info" size={16} color={theme.textMuted} />
              </TouchableOpacity>
            ) : (
              <AppIcon name="chevron-right" size={18} color={theme.textMuted} strokeWidth={2} />
            )}
          </View>
        </View>
      </TouchableOpacity>

      {!isLast && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
    </>
  );
};

const styles = StyleSheet.create({
  rowWrapper: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  textColumn: {
    flex: 1,
    justifyContent: 'center',
    marginRight: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    ...SettingsTypography.rowTitle,
  },
  shieldBadge: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
  },
  description: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 2,
  },
  rightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: {
    ...SettingsTypography.chipText,
  },
  infoBtn: {
    padding: 2,
  },
  separator: {
    height: 0.5,
    marginLeft: 68,
  },
});
