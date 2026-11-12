import React, { type ReactNode } from 'react';
import { View, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme } from '../../../../constants/DesignTokens';
import { SettingsHeader } from '../SettingsHeader';
import { SettingsScrollView } from '../SettingsScrollView';

interface SettingsPageLayoutProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actionBadge?: string;
  scrollable?: boolean;
  contentContainerStyle?: ViewStyle;
  children: ReactNode;
}

/**
 * Standardized page shell for settings sub-pages: themed background, header, and consistent scroll container.
 */
export const SettingsPageLayout: React.FC<SettingsPageLayoutProps> = ({
  title,
  subtitle,
  onBack,
  actionBadge,
  scrollable = true,
  contentContainerStyle,
  children,
}) => {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title={title}
        subtitle={subtitle}
        onBack={onBack}
        actionBadge={actionBadge}
      />
      {scrollable ? (
        <SettingsScrollView contentContainerStyle={contentContainerStyle}>
          {children}
        </SettingsScrollView>
      ) : (
        <View style={styles.body}>{children}</View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
});
