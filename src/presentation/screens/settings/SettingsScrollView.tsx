import React from 'react';
import { ScrollView, type ScrollViewProps, StyleSheet } from 'react-native';
import { DesignTokens } from '../../../constants/DesignTokens';

/** Shared body spacing and scroll behavior for every settings page. */
export const SettingsScrollView: React.FC<ScrollViewProps> = ({
  contentContainerStyle,
  showsVerticalScrollIndicator = false,
  ...props
}) => (
  <ScrollView
    {...props}
    showsVerticalScrollIndicator={showsVerticalScrollIndicator}
    contentContainerStyle={contentContainerStyle ? [styles.content, contentContainerStyle] : undefined}
  />
);

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: 100,
    gap: DesignTokens.spacing.sm,
  },
});
