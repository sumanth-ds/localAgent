import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator, Modal } from 'react-native';
import { useTheme, Typography, ChatTypography, DesignTokens, FontFamily, FontSizes, FontWeights } from '../../shared/theme';
import type { ChatMessageItem } from '../../state/useConversationStore';
import type { AgentActionPayload } from '../../types/agentControl';
import type { ToolDisplayAction } from '../../types/tools';
import { ToolExecutionCard } from './ToolExecutionCard';
import { AgentActionCard } from './AgentActionCard';
import { AppIcon } from './AppIcon';
import { formatAttachmentSize } from '../../engine/documents/AttachmentMetadata';
import type { ChatAttachment } from '../../types/attachments';

interface ChatMessageProps {
  message: ChatMessageItem;
  onRetry?: (retryPrompt: string) => void;
  onConfirmAction?: (messageId: string, action: AgentActionPayload) => Promise<void>;
  onCancelAction?: (messageId: string, action: AgentActionPayload) => void;
  onToolAction?: (action: ToolDisplayAction) => void;
}

const ChatMessageComponent: React.FC<ChatMessageProps> = ({
  message,
  onRetry,
  onConfirmAction,
  onCancelAction,
  onToolAction,
}) => {
  const theme = useTheme();
  const isUser = message.sender === 'user';
  const [expanded, setExpanded] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment | null>(null);
  const messageColor = message.isError
    ? theme.accentDanger
    : isUser
    ? (theme.isDark ? theme.textPrimary : theme.textPrimary)
    : theme.textPrimary;
  const canCollapse = !isUser && !message.isStreaming && message.text.length > 700;
  const visibleText = canCollapse && !expanded ? makePreview(message.text) : message.text;

  return (
    <>
      <View style={[styles.wrapper, isUser ? styles.userWrapper : styles.assistantWrapper]}>
        <View style={[styles.container, isUser ? styles.userContainer : styles.assistantContainer]}>
          {!isUser && (message.text.trim().length > 0 || message.isStreaming) ? (
            <View style={styles.assistantMetaRow}>
              <View style={[styles.assistantAvatar, { backgroundColor: theme.activeTabBg }]}><AppIcon name="sparkles" size={13} color={theme.accentPrimary} /></View>
              <Text style={[styles.assistantLabel, { color: theme.textSecondary }]}>Assistant</Text>
              {message.inferenceBackend ? (
                <Text style={[styles.inferenceBackend, { color: theme.textMuted }]}>LLM · {message.inferenceBackend}</Text>
              ) : null}
              {!message.isStreaming && message.timestamp ? (
                <Text style={[styles.timestamp, { color: theme.textMuted }]}>{message.timestamp}</Text>
              ) : null}
            </View>
          ) : null}
          {/* 1. Inline Tool Execution Cards (along with chat flow) */}
          {!isUser && message.toolInvocations && message.toolInvocations.length > 0 && (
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
              />
            </View>
          )}

          {message.attachments?.map((attachment) => (
            <TouchableOpacity
              key={attachment.id}
              style={[styles.attachmentCard, {
                backgroundColor: theme.surface,
                borderColor: theme.border,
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
          {(message.text.trim().length > 0 || message.isStreaming) && (
            <View
              accessibilityLiveRegion={!isUser && message.isStreaming ? 'polite' : undefined}
              style={[
                styles.bubble,
                isUser
                  ? [
                      styles.userBubble,
                      {
                        backgroundColor: theme.isDark ? theme.surfaceElevated : theme.activeTabBg,
                        borderColor: theme.isDark ? theme.cardBorder : theme.border,
                      },
                    ]
                  : [
                      styles.assistantBubble,
                      {
                        backgroundColor: message.isError
                          ? (theme.isDark ? 'rgba(239,68,68,0.10)' : 'rgba(239,68,68,0.06)')
                          : theme.surface,
                        borderColor: message.isError
                          ? theme.accentDanger
                          : theme.cardBorder,
                      },
                    ],
              ]}
            >
              {isUser ? (
                <Text style={[styles.userMessageText, { color: messageColor }]}>
                  {message.text}
                </Text>
              ) : message.isStreaming && !message.text.trim() ? (
                <View style={styles.thinkingContainer}>
                  <ActivityIndicator size="small" color={theme.accentPrimary} style={{ marginRight: 8 }} />
                  <Text style={[styles.thinkingText, { color: theme.textSecondary }]}>Thinking…</Text>
                </View>
              ) : (
                <>
                  <FormattedMessage text={visibleText} color={messageColor} theme={theme} />
                  {message.isStreaming ? <Text style={[styles.streamingCursor, { color: theme.accentPrimary }]}>▋</Text> : null}
                </>
              )}
            </View>
          )}
          {canCollapse ? (
            <TouchableOpacity
              onPress={() => setExpanded((value) => !value)}
              style={styles.expandButton}
              accessibilityRole="button"
              accessibilityLabel={expanded ? 'Show less text' : 'Show more text'}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.expandText, { color: theme.accentPrimary }]}>{expanded ? 'Show less' : 'Show more'}</Text>
            </TouchableOpacity>
          ) : null}
          {message.isError && message.retryPrompt && onRetry && (
            <TouchableOpacity onPress={() => onRetry(message.retryPrompt!)} style={styles.retryButton} accessibilityRole="button" accessibilityLabel="Retry response">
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

function makePreview(text: string): string {
  const limit = 560;
  const sample = text.slice(0, limit);
  const paragraphBreak = sample.lastIndexOf('\n\n');
  const sentenceBreak = Math.max(sample.lastIndexOf('. '), sample.lastIndexOf('! '), sample.lastIndexOf('? '));
  const boundary = paragraphBreak > 360 ? paragraphBreak : sentenceBreak > 360 ? sentenceBreak + 1 : sample.lastIndexOf(' ');
  let preview = sample.slice(0, boundary > 0 ? boundary : limit).trim();
  if ((preview.match(/```/g) || []).length % 2 !== 0) preview = preview.replace(/```[\s\S]*$/, '').trim();
  return `${preview}…`;
}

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
    maxWidth: '85%',
  },
  userContainer: {
    alignItems: 'flex-end',
  },
  assistantContainer: {
    width: '100%',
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
    borderRadius: DesignTokens.borderRadius.md,
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    maxWidth: '100%',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm + 3,
    borderRadius: DesignTokens.borderRadius.md,
    borderTopLeftRadius: 6,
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
  expandButton: { minHeight: 48, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 12 },
  expandText: { ...ChatTypography.actionButton },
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
});
