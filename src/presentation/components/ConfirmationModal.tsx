import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { DesignTokens, useTheme } from '../../constants/DesignTokens';
import type { ToolCallPayload } from '../../types/tools';

interface ConfirmationModalProps {
  visible: boolean;
  toolCall: ToolCallPayload | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  visible,
  toolCall,
  onConfirm,
  onCancel,
}) => {
  const theme = useTheme();
  const [countdown, setCountdown] = useState(10);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!visible) {
      setCountdown(10);
      return;
    }

    setCountdown(10);
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onCancelRef.current?.(); // Automatic cancel upon timeout
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [visible]);

  if (!toolCall) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={[styles.dialog, { backgroundColor: theme.surface, borderColor: theme.accentWarning }]}>
          <View style={styles.header}>
            <Text style={styles.warningIcon}>⚠️</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Confirm action</Text>
          </View>

          <Text style={[styles.description, { color: theme.textSecondary }]}>
            Review what the assistant is about to do:
          </Text>

          <View style={[styles.payloadBox, { backgroundColor: theme.inputBg, borderColor: theme.border }]}>
            <Text style={[styles.toolName, { color: theme.textPrimary }]}>Action: {toolCall.tool}</Text>
            <Text style={[styles.params, { color: theme.textSecondary }]}>{JSON.stringify(toolCall.params, null, 2)}</Text>
          </View>

          <Text style={[styles.timerText, { color: theme.textSecondary }]}>
            Closes in <Text style={[styles.countdown, { color: theme.accentWarning }]}>{countdown}s</Text>
          </Text>

          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
              <Text style={[styles.cancelText, { color: theme.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.confirmButton} onPress={onConfirm}>
              <Text style={styles.confirmText}>Continue</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderRadius: 16,
    padding: 20,
    borderColor: DesignTokens.colors.accentWarning,
    borderWidth: 1.5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  warningIcon: {
    fontSize: 22,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  description: {
    fontSize: 13,
    color: DesignTokens.colors.textSecondary,
    lineHeight: 18,
    marginBottom: 14,
  },
  payloadBox: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    padding: 12,
    borderRadius: 8,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    marginBottom: 14,
  },
  toolName: {
    color: DesignTokens.colors.accentWarning,
    fontWeight: '700',
    fontSize: 13,
    marginBottom: 6,
  },
  params: {
    color: DesignTokens.colors.textPrimary,
    fontFamily: 'monospace',
    fontSize: 11,
  },
  timerText: {
    textAlign: 'center',
    fontSize: 12,
    color: DesignTokens.colors.textMuted,
    marginBottom: 16,
  },
  countdown: {
    color: DesignTokens.colors.accentWarning,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: DesignTokens.colors.surfaceDark,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
  },
  cancelText: {
    color: DesignTokens.colors.textSecondary,
    fontWeight: '700',
    fontSize: 13,
  },
  confirmButton: {
    flex: 1,
    backgroundColor: DesignTokens.colors.accentDanger,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
