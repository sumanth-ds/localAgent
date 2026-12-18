import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme';
import { AppIcon, type IconName } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { useReduceMotion } from '../hooks/useReduceMotion';

export interface PopupAction {
  text: string;
  onPress: () => void;
  style?: 'default' | 'cancel' | 'destructive' | 'primary';
}

export interface CustomPopupModalProps {
  visible: boolean;
  title: string;
  message?: string;
  icon?: IconName;
  iconColor?: string;
  actions: PopupAction[];
  onDismiss?: () => void;
  children?: React.ReactNode;
}

export const CustomPopupModal: React.FC<CustomPopupModalProps> = ({
  visible,
  title,
  message,
  icon,
  iconColor,
  actions,
  onDismiss,
  children,
}) => {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const boxScale = useSharedValue(0.94);
  const boxOpacity = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      boxScale.value = 0.94;
      boxOpacity.value = 0;
      return;
    }

    if (reduceMotion) {
      boxScale.value = 1;
      boxOpacity.value = 1;
    } else {
      boxScale.value = withSpring(1, { damping: 22, stiffness: 320, mass: 0.8 });
      boxOpacity.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.ease) });
    }
  }, [boxOpacity, boxScale, reduceMotion, visible]);

  const boxAnimStyle = useAnimatedStyle(() => ({
    opacity: boxOpacity.value,
    transform: [{ scale: boxScale.value }],
  }));

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={[styles.overlay, { backgroundColor: theme.glassOverlay }]}>
        <Animated.View
          style={[
            styles.box,
            {
              backgroundColor: theme.glassTintElevated,
              borderColor: theme.glassBorderStrong,
              shadowColor: theme.shadowColor,
              overflow: 'hidden',
            },
            boxAnimStyle,
          ]}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: StyleSheet.hairlineWidth * 2,
              backgroundColor: theme.glassHighlight,
            }}
          />
          {/* Header */}
          <View style={styles.header}>
            {icon ? (
              <View
                style={[
                  styles.iconBox,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <AppIcon
                  name={icon}
                  size={20}
                  color={iconColor || theme.accentPrimary}
                  strokeWidth={2}
                />
              </View>
            ) : null}
            <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
          </View>

          {/* Message */}
          {message ? (
            <Text style={[styles.message, { color: theme.textSecondary }]}>{message}</Text>
          ) : null}

          {/* Custom Content */}
          {children}

          {/* Action Buttons */}
          <View style={styles.buttonRow}>
            {actions.map((action, index) => {
              const isDestructive = action.style === 'destructive';
              const isPrimary = action.style === 'primary';
              const isCancel = action.style === 'cancel';

              let bg = theme.surfaceElevated;
              let textColor = theme.textPrimary;
              let border = theme.border;

              if (isDestructive) {
                bg = theme.accentDanger;
                textColor = theme.primaryActionText;
                border = theme.accentDanger;
              } else if (isPrimary) {
                bg = theme.accentPrimary;
                textColor = theme.primaryActionText;
                border = theme.accentPrimary;
              } else if (isCancel) {
                bg = theme.surfaceElevated;
                textColor = theme.textSecondary;
                border = theme.border;
              }

              return (
                <TouchableOpacity
                  key={`${action.text}-${index}`}
                  style={[
                    styles.button,
                    {
                      backgroundColor: bg,
                      borderColor: border,
                    },
                  ]}
                  onPress={() => {
                    triggerHaptic(isDestructive ? 'medium' : 'light');
                    action.onPress();
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={action.text}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={[styles.buttonText, { color: textColor }]}>
                    {action.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  box: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    elevation: 8,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
    letterSpacing: -0.2,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  button: {
    flex: 1,
    minWidth: 110,
    minHeight: 48,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
