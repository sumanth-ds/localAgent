import React, { type ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type ViewStyle } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';

export const SettingsSection: React.FC<{
  title?: string;
  children: ReactNode;
  style?: ViewStyle;
}> = ({ title, children, style }) => {
  const theme = useTheme();
  return (
    <View style={[styles.section, style]}>
      {title ? (
        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{title}</Text>
      ) : null}
      <View style={[styles.sectionBody, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {children}
      </View>
    </View>
  );
};

interface SettingsRowProps {
  title: string;
  description?: string;
  icon?: IconName;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  footer?: ReactNode;
  danger?: boolean;
  last?: boolean;
  accessibilityLabel?: string;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  title,
  description,
  icon,
  value,
  onPress,
  right,
  footer,
  danger,
  last,
  accessibilityLabel,
}) => {
  const theme = useTheme();

  const content = (
    <>
      <View style={styles.mainRow}>
        {icon ? (
          <View style={styles.iconBox}>
            <AppIcon
              name={icon}
              size={22}
              color={danger ? theme.accentDanger : theme.textSecondary}
              strokeWidth={2}
            />
          </View>
        ) : null}

        <View style={styles.textColumn}>
          <Text
            style={[
              styles.title,
              { color: danger ? theme.accentDanger : theme.textPrimary },
            ]}
          >
            {title}
          </Text>
          {description ? (
            <Text style={[styles.description, { color: theme.textMuted }]}>
              {description}
            </Text>
          ) : null}
        </View>

        {right ?? (
          value ? (
            <Text style={[styles.value, { color: theme.textSecondary }]} numberOfLines={1}>
              {value}
            </Text>
          ) : null
        )}

        {onPress && !right ? (
          <AppIcon name="chevron-right" size={18} color={theme.textMuted} strokeWidth={2} />
        ) : null}
      </View>

      {footer ? (
        <View style={[styles.footer, icon ? styles.footerWithIcon : undefined]}>
          {footer}
        </View>
      ) : null}

      {!last && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
    </>
  );

  if (!onPress) {
    return <View style={styles.rowWrapper} accessibilityLabel={accessibilityLabel}>{content}</View>;
  }

  return (
    <TouchableOpacity
      style={styles.rowWrapper}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || `${title}${description ? `. ${description}` : ''}`}
    >
      {content}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  section: {
    marginBottom: DesignTokens.spacing.lg,
  },
  sectionTitle: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: DesignTokens.spacing.sm,
    paddingHorizontal: DesignTokens.spacing.md,
    letterSpacing: 0,
    textTransform: 'none',
  },
  sectionBody: {
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 0,
    overflow: 'hidden',
  },
  rowWrapper: {
    // No margin - rows are inside sectionBody
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm,
  },
  iconBox: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.md,
  },
  textColumn: {
    flex: 1,
    minWidth: 0,
    marginRight: DesignTokens.spacing.sm,
  },
  title: {
    fontSize: 16,
    fontWeight: '400',
    letterSpacing: 0,
    lineHeight: 20,
  },
  description: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 16,
    marginTop: 2,
  },
  value: {
    fontSize: 15,
    fontWeight: '400',
    maxWidth: '36%',
    textAlign: 'right',
    marginRight: 6,
  },
  separator: {
    height: 0.5,
    marginLeft: 64, // Aligned with text (icon width + margin)
  },
  footer: {
    paddingTop: DesignTokens.spacing.sm,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.sm,
  },
  footerWithIcon: {
    paddingLeft: 64,
  },
});
