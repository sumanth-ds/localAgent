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
  keyboardVisible = false,
  containerStyle,
  maxLength = 4000,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const hasContent = value.trim().length > 0;
  const isSendActive = canSend !== undefined ? canSend : hasContent && !isGenerating;

  // ChatGPT-style dynamic theme colors
  const inputBgColor = theme.isDark ? '#212328' : '#F1F3F5';
  const inputBorderColor = isListening
    ? theme.accentSecondary
    : theme.isDark
    ? '#31343C'
    : '#E0E3E8';
  const attachBtnBg = theme.isDark ? '#2C2E36' : '#E6E9EE';
  const sendBtnBg = theme.isDark ? '#FFFFFF' : '#0D0E12';
  const sendIconColor = theme.isDark ? '#0D0E12' : '#FFFFFF';

  // Responsive bottom padding for tight alignment above the software keyboard
  const dynamicPaddingBottom = keyboardVisible
    ? Platform.OS === 'android'
      ? 6
      : 6
    : Math.max(insets.bottom, 12);

  return (
    <View style={[styles.outerContainer, { paddingBottom: dynamicPaddingBottom }, containerStyle]}>
      <View
        style={[
          styles.pillWrapper,
          {
            backgroundColor: inputBgColor,
            borderColor: inputBorderColor,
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
              onPress={onAttach}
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
              onPress={onStopGenerating}
              style={[styles.actionCircle, { backgroundColor: theme.accentWarning }]}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Stop generating"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon name="stop" size={13} color="#FFFFFF" strokeWidth={3} />
            </TouchableOpacity>
          ) : isSendActive ? (
            <TouchableOpacity
              onPress={onSend}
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
          ) : onToggleMic ? (
            <TouchableOpacity
              onPress={onToggleMic}
              style={[
                styles.actionCircle,
                isListening && [styles.activeMicPulse, { backgroundColor: theme.accentSecondary }],
              ]}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={isListening ? 'Stop listening' : 'Start voice input'}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon
                name="mic"
                size={19}
                color={isListening ? '#FFFFFF' : theme.textMuted}
                strokeWidth={2.1}
              />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  textInput: {
    width: '100%',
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
  activeMicPulse: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
});
