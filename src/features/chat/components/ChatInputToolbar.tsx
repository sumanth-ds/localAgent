import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { ChatGPTInputBox } from '../../../shared/ui/Input/ChatGPTInputBox';
import type { SelectedDocumentState } from '../hooks/useChatAttachments';
import { formatAttachmentSize } from '../../../engine/documents/AttachmentMetadata';
import type { STTState } from '../../../engine/voice/NativeSpeechEngine';

export interface ChatInputToolbarProps {
  inputText: string;
  onInputTextChange: (text: string) => void;
  onSend: () => void;
  isGenerating: boolean;
  selectedDocument: SelectedDocumentState | null;
  onRemoveDocument: () => void;
  onChooseDocument: () => void;
  isReadingDocument: boolean;
  sttState: STTState;
  onToggleMic: () => void;
  slashSkills: Array<{ id: string; name: string; description: string }>;
  showSlashSuggestions: boolean;
  onSelectSlashSkill: (skillName: string) => void;
  onCloseSlashSuggestions: () => void;
  keyboardVisible?: boolean;
}

export const ChatInputToolbar: React.FC<ChatInputToolbarProps> = ({
  inputText,
  onInputTextChange,
  onSend,
  isGenerating,
  selectedDocument,
  onRemoveDocument,
  onChooseDocument,
  isReadingDocument,
  sttState,
  onToggleMic,
  slashSkills,
  showSlashSuggestions,
  onSelectSlashSkill,
  onCloseSlashSuggestions,
  keyboardVisible = false,
}) => {
  const theme = useTheme();
  const isMicActive = sttState === 'LISTENING' || sttState === 'RECORDING';
  const hasTextOrDoc = inputText.trim().length > 0 || Boolean(selectedDocument);
  const canSend = hasTextOrDoc && !isGenerating;

  return (
    <View style={styles.container}>
      {/* 1. Slash Skills Auto-completion Bar */}
      {showSlashSuggestions && (
        <View
          style={[
            styles.slashSkillsContainer,
            {
              backgroundColor: theme.glassBgElevated,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          <View style={styles.slashSkillsHeader}>
            <Text style={[styles.slashSkillsTitle, { color: theme.textSecondary }]}>
              Built-in Offline Skills
            </Text>
            <TouchableOpacity
              onPress={onCloseSlashSuggestions}
              accessibilityRole="button"
              accessibilityLabel="Close offline skills suggestions"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <AppIcon name="close" size={16} color={theme.textMuted} />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.slashSkillsList} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {slashSkills.length > 0 ? (
              slashSkills.map((skill) => (
                <TouchableOpacity
                  key={skill.id}
                  style={[styles.slashSkillRow, { borderTopColor: theme.border }]}
                  onPress={() => onSelectSlashSkill(skill.name)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Ask what the ${skill.name} skill can do`}
                >
                  <AppIcon name="sparkles" size={16} color={theme.accentPrimary} />
                  <View style={styles.slashSkillText}>
                    <Text style={[styles.slashSkillName, { color: theme.textPrimary }]}>{skill.name}</Text>
                    <Text style={[styles.slashSkillDescription, { color: theme.textSecondary }]} numberOfLines={1}>
                      {skill.description}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              <Text style={[styles.noSlashSkills, { color: theme.textSecondary }]}>
                No matching skills. Try another name.
              </Text>
            )}
          </ScrollView>
        </View>
      )}

      {/* 2. Draft Document Chip */}
      {selectedDocument && (
        <View style={styles.documentChipWrapper}>
          <View style={[styles.documentChip, { backgroundColor: theme.glassBg, borderColor: theme.glassBorder }]}>
            {selectedDocument.attachment.type === 'image' ? (
              <Image
                source={{ uri: selectedDocument.attachment.localUri }}
                style={styles.attachmentThumbnail}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.fileBadge, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="file-text" size={18} color={theme.accentPrimary} />
              </View>
            )}
            <View style={styles.documentChipText}>
              <Text style={[styles.documentName, { color: theme.textPrimary }]} numberOfLines={1}>
                {selectedDocument.attachment.originalName}
              </Text>
              <Text style={[styles.documentSub, { color: theme.textSecondary }]}>
                {selectedDocument.attachment.status === 'processing'
                  ? 'Processing locally…'
                  : selectedDocument.processingError
                    ? 'Attached · contents unavailable'
                    : `${formatAttachmentSize(selectedDocument.attachment.size)} · ready`}
              </Text>
            </View>
            <TouchableOpacity onPress={onRemoveDocument} accessibilityRole="button" accessibilityLabel="Remove selected document" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <AppIcon name="close" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* 3. Reusable Modular ChatGPT Input Box */}
      <ChatGPTInputBox
        value={inputText}
        onChangeText={onInputTextChange}
        onSend={onSend}
        canSend={canSend}
        isGenerating={isGenerating}
        onAttach={onChooseDocument}
        isAttaching={isReadingDocument}
        isListening={isMicActive}
        onToggleMic={onToggleMic}
        keyboardVisible={keyboardVisible}
        placeholder="Message Kyvanta…"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    flexShrink: 0,
  },
  documentChipWrapper: {
    paddingHorizontal: DesignTokens.spacing.md,
  },
  documentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    padding: DesignTokens.spacing.sm,
    marginBottom: DesignTokens.spacing.xs,
    gap: DesignTokens.spacing.sm,
  },
  attachmentThumbnail: {
    width: 36,
    height: 36,
    borderRadius: 6,
  },
  fileBadge: {
    width: 36,
    height: 36,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  documentChipText: {
    flex: 1,
  },
  documentName: {
    ...Typography.secondary,
    fontWeight: '600',
  },
  documentSub: {
    ...Typography.caption,
  },
  slashSkillsContainer: {
    marginHorizontal: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.xs,
    maxHeight: 180,
    overflow: 'hidden',
    elevation: 4,
  },
  slashSkillsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.xs,
  },
  slashSkillsTitle: {
    ...Typography.caption,
    textTransform: 'uppercase',
  },
  slashSkillsList: {
    maxHeight: 140,
  },
  slashSkillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.sm,
    borderTopWidth: 1,
    gap: DesignTokens.spacing.sm,
  },
  slashSkillText: {
    flex: 1,
  },
  slashSkillName: {
    ...Typography.bodyMedium,
  },
  slashSkillDescription: {
    ...Typography.caption,
  },
  noSlashSkills: {
    ...Typography.caption,
    padding: DesignTokens.spacing.md,
    textAlign: 'center',
  },
});
