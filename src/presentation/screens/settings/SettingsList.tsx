import React, { type ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type ViewStyle } from 'react-native';
import { useTheme, SettingsTypography } from '../../../shared/theme';
import { triggerHaptic } from '../../../shared/utils/haptics';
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
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{title}</Text>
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
      onPress={() => {
        triggerHaptic('light');
        onPress();
      }}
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
    marginBottom: 20,
  },
  sectionTitle: {
    ...SettingsTypography.sectionHeader,
    marginBottom: 8,
    marginTop: 4,
    paddingHorizontal: 8,
  },
  sectionBody: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  rowWrapper: {
    // No margin - rows are inside sectionBody
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  iconBox: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  textColumn: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    marginRight: 12,
  },
  title: {
    ...SettingsTypography.rowTitle,
  },
  description: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 3,
  },
  value: {
    ...SettingsTypography.rowValue,
    maxWidth: '40%',
    textAlign: 'right',
    marginRight: 6,
  },
  separator: {
    height: 0.5,
    marginLeft: 56, // 16 padding + 26 icon + 14 margin = 56
  },
  footer: {
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  footerWithIcon: {
    paddingLeft: 56,
  },
});
