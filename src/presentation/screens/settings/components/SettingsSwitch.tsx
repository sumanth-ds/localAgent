import React from 'react';
import { Switch, type SwitchProps } from 'react-native';
import { useTheme } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { getSwitchColors } from '../themeHelpers';

/**
 * Standardized Switch control for all settings pages using active theme colors.
 */
export const SettingsSwitch: React.FC<SwitchProps> = ({
  thumbColor,
  trackColor,
  onValueChange,
  ...props
}) => {
  const theme = useTheme();
  const colors = getSwitchColors(theme);

  return (
    <Switch
      {...props}
      onValueChange={
        onValueChange
          ? (val) => {
              triggerHaptic('selection');
              onValueChange(val);
            }
          : undefined
      }
      thumbColor={thumbColor ?? colors.thumbColor}
      trackColor={trackColor ?? colors.trackColor}
    />
  );
};
