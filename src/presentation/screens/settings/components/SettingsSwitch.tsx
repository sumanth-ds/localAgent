import React from 'react';
import { Switch, type SwitchProps } from 'react-native';
import { useTheme } from '../../../../constants/DesignTokens';
import { getSwitchColors } from '../themeHelpers';

/**
 * Standardized Switch control for all settings pages using active theme colors.
 */
export const SettingsSwitch: React.FC<SwitchProps> = ({
  thumbColor,
  trackColor,
  ...props
}) => {
  const theme = useTheme();
  const colors = getSwitchColors(theme);

  return (
    <Switch
      {...props}
      thumbColor={thumbColor ?? colors.thumbColor}
      trackColor={trackColor ?? colors.trackColor}
    />
  );
};
