import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../../../constants/DesignTokens';
import { AppIcon } from '../../../components/AppIcon';
import type { SkillSubGroup } from '../types';

interface SkillCategoryGroupProps {
  group: SkillSubGroup;
  children: React.ReactNode;
}

export const SkillCategoryGroup: React.FC<SkillCategoryGroupProps> = ({ group, children }) => {
  const theme = useTheme();

  return (
    <View style={styles.sectionContainer}>
      {/* Category Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <AppIcon name={group.icon} size={16} color={theme.accentPrimary} strokeWidth={2.2} />
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{group.title}</Text>
        </View>
        <View style={[styles.countBadge, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
          <Text style={[styles.countText, { color: theme.textSecondary }]}>
            {group.skills.length}
          </Text>
        </View>
      </View>

      {group.subtitle ? (
        <Text style={[styles.sectionSubtitle, { color: theme.textMuted }]}>{group.subtitle}</Text>
      ) : null}

      {/* Cards List Body */}
      <View
        style={[
          styles.sectionBody,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  sectionContainer: {
    marginBottom: 22,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  countBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 12,
    paddingHorizontal: 8,
    marginBottom: 10,
    lineHeight: 16,
  },
  sectionBody: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
});
