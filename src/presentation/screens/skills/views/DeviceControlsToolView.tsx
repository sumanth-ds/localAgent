import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon, type IconName } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface DeviceControlsToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

interface ControlTile {
  action: string;
  label: string;
  icon: IconName;
  toggleable: boolean;
}

const CONTROL_TILES: readonly ControlTile[] = [
  { action: 'torch', label: 'Flashlight', icon: 'zap', toggleable: true },
  { action: 'wifi', label: 'Wi-Fi', icon: 'wifi', toggleable: true },
  { action: 'bluetooth', label: 'Bluetooth', icon: 'sliders', toggleable: true },
  { action: 'hotspot', label: 'Hotspot', icon: 'globe', toggleable: true },
  { action: 'mobile_data', label: 'Mobile Data', icon: 'activity', toggleable: true },
  { action: 'battery', label: 'Battery Status', icon: 'battery-charging', toggleable: false },
];

export const DeviceControlsToolView: React.FC<DeviceControlsToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [states, setStates] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleTilePress = async (tile: ControlTile) => {
    triggerHaptic('medium');
    const nextEnabled = !states[tile.action];
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'device_commands',
        tile.action,
        tile.toggleable ? { enabled: nextEnabled } : {},
        { sessionId: `dev-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      if (tile.toggleable && res.success) {
        setStates((prev) => ({ ...prev, [tile.action]: nextEnabled }));
      }
      setStatusMessage(res.message);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Device action failed.');
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Device Controls"
      subtitle="Quick hardware & system toggles"
      icon="zap"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.grid}>
          {CONTROL_TILES.map((tile) => {
            const active = Boolean(states[tile.action]);
            return (
              <TouchableOpacity
                key={tile.action}
                style={[
                  styles.tile,
                  {
                    backgroundColor: active ? theme.activeTabBg : theme.glassTint,
                    borderColor: active ? theme.accentPrimary : theme.glassBorderStrong,
                  },
                ]}
                onPress={() => void handleTilePress(tile)}
                accessibilityRole="button"
                accessibilityLabel={`Toggle ${tile.label}`}
                accessibilityState={{ checked: active }}
              >
                <View style={[styles.iconCircle, { backgroundColor: active ? theme.accentPrimary : theme.accentSoft }]}>
                  <AppIcon
                    name={tile.icon}
                    size={22}
                    color={active ? theme.primaryActionText : theme.accentPrimary}
                  />
                </View>
                <Text style={[styles.tileLabel, { color: theme.textPrimary }]}>{tile.label}</Text>
                <Text style={[styles.tileState, { color: active ? theme.accentPrimary : theme.textSecondary }]}>
                  {tile.toggleable ? (active ? 'On' : 'Tap to toggle') : 'Inspect'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {statusMessage && (
          <View style={[styles.statusCard, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
            <Text style={[styles.statusText, { color: theme.textPrimary }]}>{statusMessage}</Text>
          </View>
        )}
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    width: '48%',
    minHeight: 112,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: { fontSize: 15, fontWeight: '700', marginTop: 10 },
  tileState: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  statusCard: { borderRadius: 14, borderWidth: 1, padding: 14 },
  statusText: { fontSize: 13, lineHeight: 19 },
});
