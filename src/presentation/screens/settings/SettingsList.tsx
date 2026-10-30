import React, { type ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type ViewStyle } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';

export const SettingsSection: React.FC<{ title: string; children: ReactNode; style?: ViewStyle }> = ({ title, children, style }) => {
  const theme = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, style]}>
      <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{title}</Text>
      <View>{children}</View>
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
  title, description, icon, value, onPress, right, footer, danger, last, accessibilityLabel,
}) => {
  const theme = useTheme();
  const content = (
    <>
      <View style={styles.mainRow}>
        {icon ? <View style={[styles.iconBox, { backgroundColor: theme.surfaceElevated }]}><AppIcon name={icon} size={18} color={danger ? theme.accentDanger : theme.accentPrimary} strokeWidth={1.8} /></View> : null}
        <View style={styles.textColumn}>
          <Text style={[styles.title, { color: danger ? theme.accentDanger : theme.textPrimary }]}>{title}</Text>
          {description ? <Text style={[styles.description, { color: theme.textSecondary }]}>{description}</Text> : null}
        </View>
        {right ?? (value ? <Text style={[styles.value, { color: theme.textSecondary }]} numberOfLines={1}>{value}</Text> : null)}
        {onPress && !right ? <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text> : null}
      </View>
      {footer ? <View style={[styles.footer, icon && styles.footerWithIcon]}>{footer}</View> : null}
      {!last ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
    </>
  );

  if (!onPress) return <View accessibilityLabel={accessibilityLabel}>{content}</View>;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.65} accessibilityRole="button" accessibilityLabel={accessibilityLabel || `${title}${description ? `. ${description}` : ''}`}>
      {content}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  section: { marginBottom: 18, borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingTop: 13, overflow: 'hidden' },
  sectionTitle: { fontSize: 11, fontWeight: '700', marginBottom: 4, paddingHorizontal: 2, letterSpacing: 0.8, textTransform: 'uppercase' },
  mainRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', paddingVertical: 11, gap: 12 },
  iconBox: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  textColumn: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', letterSpacing: -0.1 },
  description: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  value: { fontSize: 13, fontWeight: '500', maxWidth: '36%', textAlign: 'right' },
  chevron: { fontSize: 22, marginLeft: 2 },
  footer: { paddingBottom: 12, paddingTop: 2 },
  footerWithIcon: { marginLeft: 48 },
  divider: { height: StyleSheet.hairlineWidth },
});
