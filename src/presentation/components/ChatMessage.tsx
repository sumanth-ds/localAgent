import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator, Modal } from 'react-native';
import { useRecyclingState } from '@shopify/flash-list';
import { useTheme, Typography, ChatTypography, DesignTokens, FontFamily, FontSizes, FontWeights } from '../../shared/theme';
import { useConversationStore, type ChatMessageItem } from '../../state/useConversationStore';
import type { AgentActionPayload, ContactCandidate } from '../../types/agentControl';
import type { ToolDisplayAction } from '../../types/tools';
import { ToolExecutionCard } from './ToolExecutionCard';
import { AgentActionCard } from './AgentActionCard';
import { PrivacyBadge } from './PrivacyBadge';
import { AppIcon } from './AppIcon';
import { ClipboardService } from '../../shared/services/ClipboardService';
import { AudioPlaybackCoordinator } from '../../engine/voice/AudioPlaybackCoordinator';
import { StreamingTokenBuffer } from '../../engine/conversation/StreamingTokenBuffer';
import { parseThinkingResponse, stripThinkingForSpeech } from '../../engine/ai/ThinkingTraceParser';
import { formatAttachmentSize } from '../../engine/documents/AttachmentMetadata';
import { triggerHaptic } from '../../shared/utils/haptics';
import type { ChatAttachment } from '../../types/attachments';

interface ChatMessageProps {
  message: ChatMessageItem;
  isGenerating?: boolean;
  onRetry?: (retryPrompt: string) => void;
  onConfirmAction?: (messageId: string, action: AgentActionPayload) => Promise<void>;
  onCancelAction?: (messageId: string, action: AgentActionPayload) => void;
  onSelectCandidate?: (messageId: string, action: AgentActionPayload, candidate: ContactCandidate) => Promise<void>;
  onToolAction?: (action: ToolDisplayAction) => void;
}

const ChatMessageComponent: React.FC<ChatMessageProps> = ({
  message,
  isGenerating = false,
  onRetry,
  onConfirmAction,
  onCancelAction,
  onSelectCandidate,
  onToolAction,
}) => {
  const theme = useTheme();
  const isUser = message.sender === 'user';
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [isSpeakingThisMessage, setIsSpeakingThisMessage] = useState(false);
  const [streamedText, setStreamedText] = useState<string>(message.text);
  const [thinkingExpanded, setThinkingExpanded] = useRecyclingState<boolean>(false, [message.id]);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleMessageLike = useConversationStore((s) => s.toggleMessageLike);

  useEffect(() => {
    if (!message.isStreaming) {
      setStreamedText(message.text);
      return;
    }
    return StreamingTokenBuffer.getInstance().subscribe(message.id, (nextText) => {
      setStreamedText(nextText || message.text);
    });
  }, [message.id, message.isStreaming, message.text]);

  const effectiveText = message.isStreaming ? streamedText : message.text;
  const parsedResponse = useMemo(
    () =>
      isUser
        ? { thought: '', answer: effectiveText, isThinkingInProgress: false, format: 'none' as const }
        : parseThinkingResponse(effectiveText, { isStreaming: message.isStreaming }),
    [effectiveText, isUser, message.isStreaming]
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isUser) return;
    const coordinator = AudioPlaybackCoordinator.getInstance();
    return coordinator.subscribe((snapshot) => {
      setIsSpeakingThisMessage(
        snapshot.isSpeaking &&
          snapshot.owner === 'chat' &&
          snapshot.activeMessageId === message.id
      );
    });
  }, [isUser, message.id]);

  const handleCopy = async () => {
    triggerHaptic('light');
    const result = await ClipboardService.copyText(message.text);
    setCopyState(result.copied ? 'copied' : 'error');
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopyState('idle');
    }, 1500);
  };

  const handleSpeakToggle = () => {
    triggerHaptic('light');
    const speakableText = stripThinkingForSpeech(message.text);
    if (!speakableText) return;
    void AudioPlaybackCoordinator.getInstance().speakMessage(message.id, speakableText);
  };

  const handleRegenerate = () => {
    if (isGenerating || !onRetry) return;
    triggerHaptic('light');
    const messages = useConversationStore.getState().activeMessages;
    const linkedPrompt = message.replyToMessageId
      ? messages.find((m) => m.id === message.replyToMessageId)?.text
      : undefined;
    const promptToRetry = linkedPrompt || message.retryPrompt;
    if (promptToRetry) {
      onRetry(promptToRetry);
    }
  };

  const showOnDeviceBadge =
    !message.isError && message.inferenceSource === 'on-device';
  const showActionBar =
    !isUser &&
    !message.isStreaming &&
    !message.isError &&
    message.text.trim().length > 0;
  const canRegenerate = Boolean(
    onRetry && (message.replyToMessageId || message.retryPrompt)
  );
  const messageColor = message.isError
    ? theme.accentDanger
    : isUser
      ? (theme.isDark ? theme.textPrimary : theme.textPrimary)
      : theme.textPrimary;

  return (
    <>
      <View style={[styles.wrapper, isUser ? styles.userWrapper : styles.assistantWrapper]}>
        <View style={[styles.container, isUser ? styles.userContainer : styles.assistantContainer]}>
          {!isUser && (effectiveText.trim().length > 0 || message.isStreaming) ? (
            <View style={styles.assistantMetaRow}>
              <AppIcon name="sparkles" size={14} color={theme.accentPrimary} />
              <Text style={[styles.assistantLabel, { color: theme.textPrimary }]}>Kyvanta</Text>
              {showOnDeviceBadge ? <PrivacyBadge label="On-Device" /> : null}
              {!message.isStreaming && message.timestamp ? (
                <Text style={[styles.timestamp, { color: theme.textMuted }]}>{message.timestamp}</Text>
              ) : null}
            </View>
          ) : null}
          {/* 1. Inline Tool Execution Cards (only when no AgentActionCard is present) */}
          {!isUser && !message.actionPayload && message.toolInvocations && message.toolInvocations.length > 0 && (
            <View style={styles.inlineToolGroup}>
              {message.toolInvocations.map((inv, idx) => (
                <View key={inv.id || idx} style={styles.inlineToolItem}>
                  <ToolExecutionCard
                    record={inv}
                    onToolAction={(action) => onToolAction?.(action)}
                  />
                </View>
              ))}
            </View>
          )}

          {/* 2. Inline Agent Action Card (YouTube, WhatsApp, Phone, etc.) */}
          {!isUser && message.actionPayload && (
            <View style={styles.inlineActionContainer}>
              <AgentActionCard
                action={message.actionPayload}
                onConfirm={onConfirmAction ? () => onConfirmAction(message.id, message.actionPayload!) : undefined}
                onCancel={onCancelAction ? () => onCancelAction(message.id, message.actionPayload!) : undefined}
                onSelectCandidate={onSelectCandidate ? (candidate) => onSelectCandidate(message.id, message.actionPayload!, candidate) : undefined}
                onTriggerAction={
                  onToolAction
                    ? () => {
                        const ap = message.actionPayload!;
                        const type =
                          ap.app === 'phone'
                            ? 'call'
                            : ap.app === 'sms'
                              ? 'sms'
                              : ap.app === 'whatsapp'
                                ? 'whatsapp'
                                : 'rerun';
                        onToolAction({
                          type,
                          label: ap.title,
                          toolName: ap.app === 'system' ? ap.action : ap.app,
                          contactName: ap.details.contact,
                          phoneNumber: ap.details.phone,
                          message: ap.details.message || ap.details.query,
                          params: { ...ap.details, action: ap.action },
                        });
                      }
                    : undefined
                }
              />
            </View>
          )}

          {message.attachments?.map((attachment) => (
            <TouchableOpacity
              key={attachment.id}
              style={[styles.attachmentCard, {
                backgroundColor: theme.glassBgSecondary,
                borderColor: theme.glassBorder,
              }]}
              accessibilityRole="button"
              accessibilityLabel={`View attachment: ${attachment.originalName || 'file'}`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => {
                if (attachment.type === 'image' || attachment.type === 'pdf' || attachment.type === 'document') {
                  setPreviewAttachment(attachment);
                }
              }}
              activeOpacity={attachment.type === 'image' || attachment.type === 'pdf' || attachment.type === 'document' ? 0.7 : 1}
            >
              {attachment.type === 'image' ? (
                <ImageAttachmentPreview uri={attachment.thumbnailUri || attachment.localUri} name={attachment.originalName} />
              ) : (
                <View style={[styles.attachmentFileIcon, { backgroundColor: theme.activeTabBg }]}>
                  <AppIcon name="file-text" size={20} color={theme.accentPrimary} />
                </View>
              )}
              <View style={styles.attachmentDetails}>
                <Text style={[styles.attachmentName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {attachment.originalName}
                </Text>
                <Text style={[styles.attachmentMeta, { color: theme.textSecondary }]}>
                  {attachment.type.toUpperCase()} · {formatAttachmentSize(attachment.size)}
                </Text>
              </View>
              {(attachment.type === 'image' || attachment.type === 'pdf' || attachment.type === 'document') && (
                <AppIcon name="maximize" size={16} color={theme.textMuted} />
              )}
            </TouchableOpacity>
          ))}

          {/* 3. Message Text Bubble */}
          {(effectiveText.trim().length > 0 || message.isStreaming) && (
            <View
              accessibilityLiveRegion={!isUser && message.isStreaming ? 'polite' : undefined}
              style={[
                isUser
                  ? [
                    styles.bubble,
                    styles.userBubble,
                    {
                      backgroundColor: theme.isDark ? theme.glassBgElevated : theme.accentSoft,
                      borderColor: theme.glassBorder,
                    },
                  ]
                  : message.isError
                    ? [
                      styles.bubble,
                      styles.assistantErrorBubble,
                      {
                        backgroundColor: theme.dangerSoft,
                        borderColor: theme.accentDanger,
                      },
                    ]
                    : styles.assistantPlainContent,
              ]}
            >
              {isUser ? (
                <Text style={[styles.userMessageText, { color: messageColor }]}>
                  {effectiveText}
                </Text>
              ) : message.isStreaming && !effectiveText.trim() ? (
                <View style={styles.thinkingContainer}>
                  <ActivityIndicator size="small" color={theme.accentPrimary} style={{ marginRight: 8 }} />
                  <Text style={[styles.thinkingText, { color: theme.textSecondary }]}>Thinking…</Text>
                </View>
              ) : (
                <>
                  {parsedResponse.thought.length > 0 && (
                    <View
                      style={[
                        styles.thinkingAccordion,
                        {
                          backgroundColor: theme.glassBgSecondary,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        style={styles.thinkingAccordionHeader}
                        onPress={() => setThinkingExpanded((prev) => !prev)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          thinkingExpanded ? 'Collapse reasoning trace' : 'Expand reasoning trace'
                        }
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <View style={styles.thinkingHeaderLeft}>
                          <AppIcon name="sparkles" size={13} color={theme.accentPrimary} />
                          <Text style={[styles.thinkingHeaderTitle, { color: theme.textSecondary }]}>
                            {parsedResponse.isThinkingInProgress ? 'Thinking…' : 'Thought process'}
                          </Text>
                        </View>
                        <AppIcon
                          name={thinkingExpanded ? 'arrow-up' : 'chevron-right'}
                          size={14}
                          color={theme.textMuted}
                        />
                      </TouchableOpacity>
                      {thinkingExpanded && (
                        <Text style={[styles.thinkingBodyText, { color: theme.textSecondary }]}>
                          {parsedResponse.thought}
                        </Text>
                      )}
                    </View>
                  )}
                  {parsedResponse.answer.length > 0 && (
                    <FormattedMessage text={parsedResponse.answer} color={messageColor} theme={theme} />
                  )}
                  {message.isStreaming ? <Text style={[styles.streamingCursor, { color: theme.accentPrimary }]}>▋</Text> : null}
                </>
              )}
            </View>
          )}
          {isUser && message.timestamp ? (
            <Text style={[styles.userTimestamp, { color: theme.textMuted }]}>
              {message.timestamp}
            </Text>
          ) : null}
          {showActionBar && (
            <View style={styles.actionBarRow}>
              <TouchableOpacity
                onPress={() => void handleCopy()}
                style={[
                  styles.messageActionBtn,
                  {
                    backgroundColor: theme.glassBgSecondary,
                    borderColor: copyState === 'error' ? theme.accentDanger : theme.glassBorder,
                  },
                ]}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={
                  copyState === 'copied'
                    ? 'Copied to clipboard'
                    : copyState === 'error'
                      ? 'Clipboard unavailable'
                      : 'Copy response'
                }
              >
                <AppIcon
                  name={copyState === 'copied' ? 'check' : copyState === 'error' ? 'alert' : 'copy'}
                  size={15}
                  color={
                    copyState === 'copied'
                      ? theme.accentSecondary
                      : copyState === 'error'
                        ? theme.accentDanger
                        : theme.textSecondary
                  }
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSpeakToggle}
                style={[
                  styles.messageActionBtn,
                  {
                    backgroundColor: isSpeakingThisMessage ? theme.activeTabBg : theme.glassBgSecondary,
                    borderColor: isSpeakingThisMessage ? theme.accentPrimary : theme.glassBorder,
                  },
                ]}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={isSpeakingThisMessage ? 'Stop reading aloud' : 'Read response aloud'}
                accessibilityState={{ selected: isSpeakingThisMessage }}
              >
                <AppIcon
                  name={isSpeakingThisMessage ? 'stop' : 'volume'}
                  size={15}
                  color={isSpeakingThisMessage ? theme.accentPrimary : theme.textSecondary}
                />
              </TouchableOpacity>

              {canRegenerate && (
                <TouchableOpacity
                  onPress={handleRegenerate}
                  disabled={isGenerating}
                  style={[
                    styles.messageActionBtn,
                    {
                      backgroundColor: theme.glassBgSecondary,
                      borderColor: theme.glassBorder,
                      opacity: isGenerating ? 0.45 : 1,
                    },
                  ]}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Regenerate response"
                  accessibilityState={{ disabled: isGenerating }}
                >
                  <AppIcon name="refresh" size={15} color={theme.textSecondary} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => {
                  triggerHaptic('selection');
                  toggleMessageLike(message.id);
                }}
                style={[
                  styles.messageActionBtn,
                  {
                    backgroundColor: message.liked ? theme.activeTabBg : theme.glassBgSecondary,
                    borderColor: message.liked ? theme.accentPrimary : theme.glassBorder,
                  },
                ]}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={message.liked ? 'Unlike response' : 'Like response'}
                accessibilityState={{ selected: Boolean(message.liked) }}
              >
                <AppIcon
                  name="thumbs-up"
                  size={15}
                  color={message.liked ? theme.accentPrimary : theme.textSecondary}
                />
              </TouchableOpacity>
            </View>
          )}
          {message.isError && message.retryPrompt && onRetry && (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('light');
                onRetry(message.retryPrompt!);
              }}
              style={styles.retryButton}
              accessibilityRole="button"
              accessibilityLabel="Retry response"
            >
              <AppIcon name="refresh" size={15} color={theme.textSecondary} />
              <Text style={[styles.retryText, { color: theme.textSecondary }]}>Try again</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Attachment Preview Modal */}
      {previewAttachment && (
        <Modal
          visible={true}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setPreviewAttachment(null)}
        >
          <View style={styles.previewModalOverlay}>
            <TouchableOpacity
              style={styles.previewModalClose}
              onPress={() => setPreviewAttachment(null)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Close attachment preview"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <View style={[styles.previewCloseButton, { backgroundColor: 'rgba(0,0,0,0.6)' }]}>
                <AppIcon name="x" size={24} color={DesignTokens.colors.white} strokeWidth={2.5} />
              </View>
            </TouchableOpacity>

            <View style={styles.previewModalContent}>
              {previewAttachment.type === 'image' ? (
                <Image
                  source={{ uri: previewAttachment.localUri }}
                  style={styles.previewImage}
                  resizeMode="contain"
                />
              ) : (
                <View style={[styles.previewPlaceholder, { backgroundColor: theme.surface }]}>
                  <AppIcon name="file-text" size={64} color={theme.textMuted} />
                  <Text style={[styles.previewFileName, { color: theme.textPrimary }]}>
                    {previewAttachment.originalName}
                  </Text>
                  <Text style={[styles.previewFileInfo, { color: theme.textSecondary }]}>
                    {previewAttachment.type.toUpperCase()} · {formatAttachmentSize(previewAttachment.size)}
                  </Text>
                  <Text style={[styles.previewHint, { color: theme.textMuted }]}>
                    Full preview not available
                  </Text>
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}
    </>
  );
};

// Streaming updates replace only the last message object, so memoization keeps
// already-rendered messages from re-parsing their markdown on every token.
export const ChatMessage = React.memo(ChatMessageComponent);

const ImageAttachmentPreview: React.FC<{ uri: string; name: string }> = ({ uri, name }) => {
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  if (failed) {
    return (
      <View style={[styles.attachmentImageFallback, { backgroundColor: theme.surfaceElevated }]}>
        <AppIcon name="file-text" size={20} color={theme.textSecondary} />
        <Text style={{ color: theme.textSecondary, fontSize: 9 }}>Preview unavailable</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={styles.attachmentImage}
      resizeMode="cover"
      resizeMethod="resize"
      onError={() => setFailed(true)}
      accessibilityLabel={`Image attachment ${name}`}
    />
  );
};

type MessageTheme = ReturnType<typeof useTheme>;

const FormattedMessage: React.FC<{ text: string; color: string; theme: MessageTheme }> = ({ text, color, theme }) => {
  const lines = text.split('\n');
  const blocks: Array<{ type: 'paragraph' | 'heading' | 'bullet' | 'number' | 'quote' | 'code' | 'spacer'; text: string; level?: number; marker?: string }> = [];
  let paragraph: string[] = [];
  let codeLines: string[] = [];
  let inCode = false;
  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
      paragraph = [];
    }
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) {
        blocks.push({ type: 'code', text: codeLines.join('\n') });
        codeLines = [];
      } else flushParagraph();
      inCode = !inCode;
      continue;
    }
    if (inCode) { codeLines.push(line); continue; }
    if (!line.trim()) { flushParagraph(); if (blocks.length && blocks[blocks.length - 1].type !== 'spacer') blocks.push({ type: 'spacer', text: '' }); continue; }
    const heading = line.match(/^\s*(#{1,3})\s+(.+)$/);
    const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
    const number = line.match(/^\s*\d+[.)]\s+(.+)$/);
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (heading || bullet || number || quote) {
      flushParagraph();
      if (heading) blocks.push({ type: 'heading', text: heading[2], level: heading[1].length });
      else if (bullet) blocks.push({ type: 'bullet', text: bullet[1] });
      else if (number) blocks.push({ type: 'number', text: number[1], marker: number[0].match(/^\s*(\d+[.)])/)?.[1] });
      else if (quote) blocks.push({ type: 'quote', text: quote[1] });
    } else paragraph.push(line);
  }
  if (inCode) blocks.push({ type: 'code', text: codeLines.join('\n') });
  flushParagraph();

  return <View style={styles.formattedContent}>
    {blocks.map((block, index) => {
      if (block.type === 'spacer') return <View key={`s${index}`} style={styles.blockSpacer} />;
      if (block.type === 'code') return <View key={`c${index}`} style={[styles.codeBlock, { backgroundColor: theme.inputBg, borderColor: theme.border }]}><Text selectable style={[styles.codeText, { color }]}>{block.text}</Text></View>;
      if (block.type === 'bullet' || block.type === 'number') return <View key={`l${index}`} style={styles.listRow}><Text style={[styles.listMarker, { color: theme.accentPrimary }]}>{block.type === 'bullet' ? '•' : block.marker}</Text><Text selectable style={[styles.messageText, styles.listText, { color }]}>{renderInline(block.text, color, theme)}</Text></View>;
      if (block.type === 'quote') return <View key={`q${index}`} style={[styles.quoteBlock, { borderLeftColor: theme.accentPrimary }]}><Text selectable style={[styles.messageText, { color: theme.textSecondary, fontStyle: 'italic' }]}>{renderInline(block.text, color, theme)}</Text></View>;
      if (block.type === 'heading') return <Text key={`h${index}`} selectable style={[styles.heading, { color, fontSize: block.level === 1 ? 20 : block.level === 2 ? 18 : 16 }]}>{renderInline(block.text, color, theme)}</Text>;
      return <Text key={`p${index}`} selectable style={[styles.messageText, { color }]}>{renderInline(block.text, color, theme)}</Text>;
    })}
  </View>;
};

function renderInline(text: string, color: string, theme: MessageTheme): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <Text key={index} style={{ fontWeight: '700' }}>{part.slice(2, -2)}</Text>;
    if (part.startsWith('*') && part.endsWith('*')) return <Text key={index} style={{ fontStyle: 'italic' }}>{part.slice(1, -1)}</Text>;
    if (part.startsWith('`') && part.endsWith('`')) return <Text key={index} style={{ color: theme.accentPrimary, fontFamily: 'monospace', backgroundColor: theme.surfaceElevated }}>{part.slice(1, -1)}</Text>;
    return <Text key={index} style={{ color }}>{part}</Text>;
  });
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 6,
    paddingHorizontal: DesignTokens.spacing.md,
    width: '100%',
  },
  userWrapper: {
    alignItems: 'flex-end',
  },
  assistantWrapper: {
    alignItems: 'flex-start',
  },
  container: {
  },
  userContainer: {
    maxWidth: '85%',
    alignItems: 'flex-end',
  },
  assistantContainer: {
    width: '100%',
    maxWidth: '100%',
    alignItems: 'flex-start',
  },
  assistantMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  assistantAvatar: { width: 20, height: 20, borderRadius: DesignTokens.borderRadius.sm, alignItems: 'center', justifyContent: 'center' },
  assistantLabel: { ...ChatTypography.assistantLabel },
  inferenceBackend: { fontSize: FontSizes.tiny, fontWeight: FontWeights.semibold, fontFamily: FontFamily.sans },
  timestamp: { fontSize: FontSizes.tiny, fontFamily: FontFamily.sans, marginLeft: 3 },
  inlineToolGroup: {
    width: '100%',
    marginBottom: 6,
  },
  inlineToolItem: {
    marginBottom: 4,
  },
  inlineActionContainer: {
    width: '100%',
    marginBottom: 6,
  },
  attachmentCard: {
    maxWidth: 260,
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm + 2,
    padding: DesignTokens.spacing.sm,
    marginBottom: 6,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  attachmentImage: { width: 88, height: 70, borderRadius: DesignTokens.borderRadius.sm, backgroundColor: DesignTokens.colors.surfaceDark },
  attachmentImageFallback: { width: 88, height: 70, borderRadius: DesignTokens.borderRadius.sm, alignItems: 'center', justifyContent: 'center', gap: 4 },
  attachmentFileIcon: { width: 40, height: 40, borderRadius: DesignTokens.borderRadius.sm + 2, alignItems: 'center', justifyContent: 'center' },
  attachmentDetails: { flex: 1, minWidth: 0 },
  attachmentName: { fontSize: FontSizes.sm, fontWeight: FontWeights.semibold, fontFamily: FontFamily.sans },
  attachmentMeta: { fontSize: FontSizes.tiny, fontFamily: FontFamily.sans, marginTop: 3 },
  bubble: {
    borderWidth: 1,
  },
  userBubble: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm + 2,
    borderRadius: 18,
    borderBottomRightRadius: 6,
  },
  assistantPlainContent: {
    width: '100%',
    paddingVertical: DesignTokens.spacing.xs,
  },
  assistantErrorBubble: {
    width: '100%',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm + 3,
    borderRadius: 18,
    borderTopLeftRadius: 6,
  },
  actionBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
    marginTop: DesignTokens.spacing.sm,
  },
  messageActionBtn: {
    width: 34,
    height: 34,
    borderRadius: DesignTokens.borderRadius.sm + 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thinkingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  thinkingText: {
    ...ChatTypography.thinking,
  },
  formattedContent: { maxWidth: '100%' },
  messageText: {
    ...ChatTypography.assistantBubble,
  },
  heading: { ...ChatTypography.heading, marginTop: 5, marginBottom: 3 },
  blockSpacer: { height: 7 },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 3, paddingRight: 2, marginVertical: 2 },
  listMarker: { width: 18, ...ChatTypography.listMarker },
  listText: { flex: 1 },
  quoteBlock: { borderLeftWidth: 3, paddingLeft: 10, marginVertical: 4 },
  codeBlock: { width: '100%', padding: DesignTokens.spacing.sm + 3, borderRadius: DesignTokens.borderRadius.sm, borderWidth: 1, marginVertical: 5 },
  codeText: { ...ChatTypography.codeBlock },
  streamingCursor: { fontSize: FontSizes.lg, marginTop: 2 },
  userMessageText: {
    ...ChatTypography.userBubble,
  },
  userTimestamp: {
    alignSelf: 'flex-end',
    marginTop: 4,
    fontSize: FontSizes.tiny,
    fontFamily: FontFamily.sans,
  },
  retryButton: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 8, alignSelf: 'flex-start', paddingHorizontal: 8 },
  retryText: { ...Typography.secondary, fontWeight: FontWeights.medium },
  // Preview Modal
  previewModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewModalClose: {
    position: 'absolute',
    top: 44,
    right: DesignTokens.spacing.md,
    zIndex: 10,
  },
  previewCloseButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewModalContent: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: DesignTokens.spacing.md,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: DesignTokens.spacing.xl,
    borderRadius: DesignTokens.borderRadius.lg,
    gap: DesignTokens.spacing.md,
  },
  previewFileName: {
    ...Typography.heading,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.sm,
  },
  previewFileInfo: {
    ...Typography.secondary,
    textAlign: 'center',
  },
  previewHint: {
    ...Typography.caption,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.sm,
  },
  thinkingAccordion: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    paddingHorizontal: DesignTokens.spacing.sm + 2,
    paddingVertical: DesignTokens.spacing.xs + 2,
    marginBottom: DesignTokens.spacing.sm,
  },
  thinkingAccordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  thinkingHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs + 2,
  },
  thinkingHeaderTitle: {
    ...Typography.caption,
    fontWeight: '600',
  },
  thinkingBodyText: {
    ...Typography.secondary,
    marginTop: DesignTokens.spacing.xs,
    lineHeight: 18,
  },
});
