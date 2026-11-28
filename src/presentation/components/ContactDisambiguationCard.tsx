import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  useTheme,
  DesignTokens,
  FontFamily,
  FontSizes,
  FontWeights,
} from '../../shared/theme';
import { AppIcon } from './AppIcon';
import type { ContactCandidate } from '../../types/agentControl';

export interface ContactDisambiguationCardProps {
  query: string;
  candidates: ContactCandidate[];
  actionLabel?: string;
  onSelect: (candidate: ContactCandidate) => void;
  onCancel?: () => void;
}

export const ContactDisambiguationCard: React.FC<ContactDisambiguationCardProps> = ({
  query,
  candidates,
  actionLabel = 'Select a contact',
  onSelect,
  onCancel,
}) => {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: theme.accentWarning,
        },
      ]}
      accessibilityLabel={`Multiple contacts found for ${query}`}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.iconBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
            <AppIcon name="users" size={16} color={theme.accentWarning} />
          </View>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
              {actionLabel}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              Multiple matches for “{query}”
            </Text>
          </View>
        </View>
        {onCancel ? (
          <TouchableOpacity
            onPress={onCancel}
            style={[styles.cancelBtn, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Cancel contact selection"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.cancelText, { color: theme.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.list}>
        {candidates.map((candidate, index) => (
          <TouchableOpacity
            key={candidate.id || `${candidate.name}-${index}`}
            style={[
              styles.candidateRow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
            activeOpacity={0.75}
            onPress={() => onSelect(candidate)}
            accessibilityRole="button"
            accessibilityLabel={`Select ${candidate.name}, ${candidate.phoneType || 'Phone'} ${candidate.maskedPhone}`}
          >
            <View style={styles.candidateInfo}>
              <View style={styles.nameRow}>
                <Text style={[styles.candidateName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {candidate.name}
                </Text>
                {candidate.phoneType ? (
                  <View style={[styles.typeBadge, { backgroundColor: theme.activeTabBg, borderColor: theme.border }]}>
                    <Text style={[styles.typeBadgeText, { color: theme.accentPrimary }]}>
                      {candidate.phoneType}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.candidatePhone, { color: theme.textSecondary }]} numberOfLines={1}>
                {candidate.maskedPhone}
              </Text>
            </View>
            <AppIcon name="chevron-right" size={16} color={theme.textMuted} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    padding: DesignTokens.spacing.md,
    marginVertical: DesignTokens.spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: DesignTokens.spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: DesignTokens.spacing.sm,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.sm,
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
  },
  subtitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    marginTop: 2,
  },
  cancelBtn: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: 6,
    minHeight: 36,
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
  },
  list: {
    gap: DesignTokens.spacing.xs,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: DesignTokens.spacing.sm,
    minHeight: 48,
  },
  candidateInfo: {
    flex: 1,
    marginRight: DesignTokens.spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
  },
  candidateName: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.semibold,
    flexShrink: 1,
  },
  typeBadge: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  typeBadgeText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
  },
  candidatePhone: {
    fontFamily: FontFamily.mono,
    fontSize: FontSizes.xs,
    marginTop: 2,
  },
});
