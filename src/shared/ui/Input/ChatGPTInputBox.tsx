import React from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Platform,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, DesignTokens, FontFamily, FontSizes, LineHeights } from '../../theme';
import { AppIcon } from '../Icon/AppIcon';
import { GlassSurface } from '../Glass/GlassSurface';
import { triggerHaptic } from '../../utils/haptics';

export interface ChatGPTInputBoxProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  placeholder?: string;
  isGenerating?: boolean;
  onStopGenerating?: () => void;
  canSend?: boolean;
  onAttach?: () => void;
  isAttaching?: boolean;
  isListening?: boolean;
  onToggleMic?: () => void;
  onOpenVoice?: () => void;
  keyboardVisible?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  maxLength?: number;
}

export const ChatGPTInputBox: React.FC<ChatGPTInputBoxProps> = ({
  value,
  onChangeText,
  onSend,
  placeholder = 'Message Kyvanta…',
  isGenerating = false,
  onStopGenerating,
  canSend,
  onAttach,
  isAttaching = false,
  isListening = false,
  onToggleMic,
  onOpenVoice,
  keyboardVisible = false,
  containerStyle,
  maxLength = 4000,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const hasContent = value.trim().length > 0;
  const isSendActive = canSend !== undefined ? canSend : hasContent && !isGenerating;

  // Adaptive Glassmorphism composer tokens
  const inputBgColor = theme.inputBg;
  void inputBgColor;
  const inputBorderColor = isListening
    ? theme.accentSecondary
    : theme.inputBorder;
  const attachBtnBg = theme.isDark ? theme.glassBgSecondary : theme.background;
  const sendBtnBg = theme.accentPrimary;
  const sendIconColor = theme.primaryActionText;

  // Responsive bottom padding for tight alignment above the software keyboard
  const dynamicPaddingBottom = keyboardVisible
    ? Platform.OS === 'android'
      ? 6
      : 6
    : Math.max(insets.bottom, 12);

  return (
    <View style={[styles.outerContainer, { paddingBottom: dynamicPaddingBottom }, containerStyle]}>
      <GlassSurface
        variant="composer"
        useNativeBlur
        style={[
          styles.pillWrapper,
          {
            borderColor: isListening ? inputBorderColor : theme.glassBorderStrong,
          },
        ]}
      >
        {/* Full-width Multi-line Text Input */}
        <TextInput
          style={[styles.textInput, { color: theme.textPrimary }]}
          placeholder={isListening ? 'Listening to speech…' : placeholder}
          placeholderTextColor={theme.textMuted}
          value={value}
          onChangeText={onChangeText}
          multiline
          maxLength={maxLength}
        />

        {/* Bottom Actions Row: (+) Attachment on Left, Send/Mic on Right */}
        <View style={styles.bottomActionsRow}>
          {/* Left Attachment Button */}
          {onAttach ? (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('light');
                onAttach();
              }}
              disabled={isAttaching || isGenerating}
              style={[styles.attachButton, { backgroundColor: attachBtnBg }]}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Add attachment or document"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              {isAttaching ? (
                <ActivityIndicator size="small" color={theme.accentPrimary} />
              ) : (
                <AppIcon name="plus" size={18} color={theme.textPrimary} strokeWidth={2.4} />
              )}
            </TouchableOpacity>
          ) : (
            <View style={styles.actionPlaceholder} />
          )}

          {/* Right Action Button (Stop, Send, or Voice) */}
          {isGenerating ? (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('light');
                onStopGenerating?.();
              }}
              style={[styles.actionCircle, { backgroundColor: theme.accentWarning }]}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Stop generating"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon name="stop" size={13} color={theme.primaryActionText} strokeWidth={3} />
            </TouchableOpacity>
          ) : isSendActive ? (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('medium');
                onSend();
              }}
              style={[styles.actionCircle, { backgroundColor: sendBtnBg }]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Send message"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon
                name="arrow-up"
                size={18}
                color={sendIconColor}
                strokeWidth={2.6}
              />
            </TouchableOpacity>
          ) : onOpenVoice ? (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('light');
                onOpenVoice();
              }}
              style={[
                styles.m3VoiceButton,
                {
                  backgroundColor: theme.accentSoft,
                  borderRadius: 20,
                },
              ]}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Open Voice Mode"
              accessibilityHint="Switch to hands-free voice mode"
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <AppIcon
                name="graphic-eq-m3"
                size={20}
                color={theme.accentPrimary}
              />
            </TouchableOpacity>
          ) : onToggleMic ? (
            <TouchableOpacity
              onPress={onToggleMic}
              style={[
                styles.m3VoiceButton,
                {
                  backgroundColor: isListening ? theme.accentSecondary : theme.accentSoft,
                  borderRadius: isListening ? 14 : 20,
                },
                isListening && styles.activeMicPulse,
              ]}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel={isListening ? 'Stop listening' : 'Start voice input'}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <AppIcon
                name={isListening ? 'graphic-eq-m3' : 'mic-m3'}
                size={20}
                color={isListening ? theme.primaryActionText : theme.accentPrimary}
              />
            </TouchableOpacity>
          ) : null}
        </View>
      </GlassSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  outerContainer: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: 4,
  },
  pillWrapper: {
    borderRadius: 24,
    borderWidth: 1,
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 16,
    elevation: 4,
  },
  textInput: {
    width: '100%',
    backgroundColor: 'transparent',
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.lg,
    lineHeight: LineHeights.lg,
    paddingTop: 4,
    paddingBottom: 6,
    paddingHorizontal: 8,
    minHeight: 34,
    maxHeight: 140,
    textAlignVertical: 'top',
  },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  attachButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  actionPlaceholder: {
    width: 34,
    height: 34,
  },
  actionCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  m3VoiceButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  activeMicPulse: {
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
});
