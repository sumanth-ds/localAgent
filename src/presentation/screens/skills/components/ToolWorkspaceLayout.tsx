import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, Typography, FontWeights } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon, type IconName } from '../../../components/AppIcon';

export interface ToolWorkspaceLayoutProps {
  title: string;
  subtitle?: string;
  icon: IconName;
  onBack: () => void;
  onOpenDetails?: () => void;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shared chrome for all 17 offline Tool mini-apps.
 * Provides consistent >=48dp back/info touch targets, themed header, and haptics.
 */
export const ToolWorkspaceLayout: React.FC<ToolWorkspaceLayoutProps> = ({
  title,
  subtitle,
  icon,
  onBack,
  onOpenDetails,
  rightAction,
  children,
}) => {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.glassTintElevated,
            borderBottomColor: theme.glassBorderStrong,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.iconBtn,
            { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorder },
          ]}
          onPress={() => {
            triggerHaptic('light');
            onBack();
          }}
          activeOpacity={0.75}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={`Back from ${title}`}
        >
          <AppIcon name="back" size={20} color={theme.textPrimary} />
        </TouchableOpacity>

        <View style={styles.titleBlock}>
          <View style={styles.titleRow}>
            <AppIcon name={icon} size={18} color={theme.accentPrimary} />
            <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.rightRow}>
          {rightAction}
          {onOpenDetails ? (
            <TouchableOpacity
              style={[
                styles.iconBtn,
                { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorder },
              ]}
              onPress={() => {
                triggerHaptic('light');
                onOpenDetails();
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`${title} tool details`}
            >
              <AppIcon name="info" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.body}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm + 2,
    borderBottomWidth: 1,
    gap: DesignTokens.spacing.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    ...Typography.sectionTitle,
    fontWeight: FontWeights.bold,
  },
  subtitle: {
    ...Typography.caption,
    marginTop: 1,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
  },
  body: {
    flex: 1,
  },
});
