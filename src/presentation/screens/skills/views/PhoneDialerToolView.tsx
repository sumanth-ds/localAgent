import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { SkillRegistry } from '../../../../engine/skills/SkillRegistry';
import { ToolWorkspaceLayout } from '../components/ToolWorkspaceLayout';

interface PhoneDialerToolViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

export const PhoneDialerToolView: React.FC<PhoneDialerToolViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [number, setNumber] = useState('');
  const [speaker, setSpeaker] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const handleCall = async () => {
    if (!number.trim()) return;
    triggerHaptic('medium');
    try {
      const res = await SkillRegistry.getInstance().executeSkill(
        'phone',
        'call',
        { phoneNumber: number.trim(), contact: number.trim(), speaker },
        { sessionId: `phone-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
      );
      setStatus(res.message);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to initiate call.');
    }
  };

  return (
    <ToolWorkspaceLayout
      title="Phone Dialer"
      subtitle="Hands-free & keypad calling"
      icon="phone"
      onBack={onBack}
      onOpenDetails={onOpenDetails}
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.displayBox, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
          <Text style={[styles.numberText, { color: number ? theme.textPrimary : theme.textMuted }]} numberOfLines={1}>
            {number || 'Enter phone number'}
          </Text>
          {number.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('light');
                setNumber((prev) => prev.slice(0, -1));
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Backspace digit"
            >
              <AppIcon name="arrow-left" size={20} color={theme.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.keypad}>
          {KEYPAD.map((digit) => (
            <TouchableOpacity
              key={digit}
              style={[styles.keyBtn, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}
              onPress={() => {
                triggerHaptic('selection');
                setNumber((prev) => prev + digit);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Dial ${digit}`}
            >
              <Text style={[styles.keyText, { color: theme.textPrimary }]}>{digit}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[
              styles.speakerBtn,
              {
                backgroundColor: speaker ? theme.activeTabBg : theme.glassTintSecondary,
                borderColor: speaker ? theme.accentPrimary : theme.glassBorder,
              },
            ]}
            onPress={() => {
              triggerHaptic('selection');
              setSpeaker((s) => !s);
            }}
            accessibilityRole="button"
            accessibilityLabel="Toggle speakerphone"
            accessibilityState={{ checked: speaker }}
          >
            <AppIcon name="volume" size={20} color={speaker ? theme.accentPrimary : theme.textSecondary} />
            <Text style={[styles.speakerText, { color: speaker ? theme.accentPrimary : theme.textSecondary }]}>
              Speaker
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.callBtn, { backgroundColor: number.trim() ? theme.accentSecondary : theme.chipBg }]}
            disabled={!number.trim()}
            onPress={() => void handleCall()}
            accessibilityRole="button"
            accessibilityLabel="Place phone call"
          >
            <AppIcon name="phone" size={20} color={number.trim() ? theme.primaryActionText : theme.textMuted} />
            <Text style={[styles.callBtnText, { color: number.trim() ? theme.primaryActionText : theme.textMuted }]}>
              Call
            </Text>
          </TouchableOpacity>
        </View>

        {status && <Text style={[styles.statusText, { color: theme.textSecondary }]}>{status}</Text>}
      </ScrollView>
    </ToolWorkspaceLayout>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: DesignTokens.spacing.md, gap: 16, paddingBottom: 32 },
  displayBox: {
    minHeight: 62,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  numberText: { fontSize: 22, fontWeight: '700', flex: 1 },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  keyBtn: {
    width: '31%',
    height: 58,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: 22, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 12 },
  speakerBtn: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  speakerText: { fontSize: 14, fontWeight: '600' },
  callBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  callBtnText: { fontSize: 16, fontWeight: '700' },
  statusText: { fontSize: 13, textAlign: 'center' },
});
