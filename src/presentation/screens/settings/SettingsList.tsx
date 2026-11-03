import React, { type ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type ViewStyle } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';

export const SettingsSection: React.FC<{
  title: string;
  children: ReactNode;
  style?: ViewStyle;
}> = ({ title, children, style }) => {
  const theme = useTheme();
  return (
    <View style={[styles.section, style]}>
      <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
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
    <View
      style={[
        styles.cardRow,
        {
          backgroundColor: theme.card,
          borderColor: danger ? `${theme.accentDanger}40` : theme.cardBorder,
        },
      ]}
    >
      <View style={styles.mainRow}>
        {icon ? (
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: danger ? `${theme.accentDanger}18` : theme.activeTabBg,
              },
            ]}
          >
            <AppIcon
              name={icon}
              size={21}
              color={danger ? theme.accentDanger : theme.accentPrimary}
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
            <Text style={[styles.description, { color: theme.textSecondary }]}>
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
          <AppIcon name="chevron-right" size={19} color={theme.textMuted} />
        ) : null}
      </View>

      {footer ? (
        <View style={[styles.footer, icon ? styles.footerWithIcon : undefined]}>
          {footer}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return <View style={styles.rowWrapper} accessibilityLabel={accessibilityLabel}>{content}</View>;
  }

  return (
    <TouchableOpacity
      style={styles.rowWrapper}
      onPress={onPress}
      activeOpacity={0.72}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || `${title}${description ? `. ${description}` : ''}`}
    >
      {content}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 8,
    paddingHorizontal: 4,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  sectionBody: {
    gap: 0,
  },
  rowWrapper: {
    marginBottom: 10,
  },
  cardRow: {
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  textColumn: {
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  description: {
    fontSize: 12.5,
    fontWeight: '400',
    lineHeight: 17,
  },
  value: {
    fontSize: 13,
    fontWeight: '500',
    maxWidth: '36%',
    textAlign: 'right',
    marginRight: 6,
  },
  footer: {
    paddingTop: 8,
  },
  footerWithIcon: {
    paddingLeft: 58,
  },
});
