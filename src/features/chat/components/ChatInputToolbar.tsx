import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { AppIcon, type IconName } from '../../../shared/ui/Icon/AppIcon';
import { ChatGPTInputBox } from '../../../shared/ui/Input/ChatGPTInputBox';
import { triggerHaptic } from '../../../shared/utils/haptics';
import type { SelectedDocumentState } from '../hooks/useChatAttachments';
import { formatAttachmentSize } from '../../../engine/documents/AttachmentMetadata';
import type { STTState } from '../../../engine/voice/NativeSpeechEngine';

export interface ChatInputToolbarProps {
  inputText: string;
  onInputTextChange: (text: string) => void;
  onSend: () => void;
  onStopGenerating?: () => void;
  isGenerating: boolean;
  selectedDocument: SelectedDocumentState | null;
  onRemoveDocument: () => void;
  onChooseImage: () => void;
  onChooseFile: () => void;
  onExploreSkills: () => void;
  isReadingDocument: boolean;
  sttState: STTState;
  onToggleMic: () => void;
  onOpenVoice?: () => void;
  slashSkills: Array<{ id: string; name: string; description: string }>;
  showSlashSuggestions: boolean;
  onSelectSlashSkill: (skillName: string) => void;
  onCloseSlashSuggestions: () => void;
  keyboardVisible?: boolean;
}

interface AttachMenuOption {
  key: string;
  label: string;
  description: string;
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
}

export const ChatInputToolbar: React.FC<ChatInputToolbarProps> = ({
  inputText,
  onInputTextChange,
  onSend,
  onStopGenerating,
  isGenerating,
  selectedDocument,
  onRemoveDocument,
  onChooseImage,
  onChooseFile,
  onExploreSkills,
  isReadingDocument,
  sttState: _sttState,
  onToggleMic: _onToggleMic,
  onOpenVoice,
  slashSkills,
  showSlashSuggestions,
  onSelectSlashSkill,
  onCloseSlashSuggestions,
  keyboardVisible = false,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [attachMenuVisible, setAttachMenuVisible] = useState(false);

  const hasTextOrDoc = inputText.trim().length > 0 || Boolean(selectedDocument);
  const canSend = hasTextOrDoc && !isGenerating;

  const quickTiles: AttachMenuOption[] = [
    {
      key: 'image',
      label: 'Images',
      description: 'Gallery',
      icon: 'image',
      accessibilityLabel: 'Select an image from gallery',
      onPress: onChooseImage,
    },
    {
      key: 'file',
      label: 'Files',
      description: 'Docs & PDFs',
      icon: 'file-text',
      accessibilityLabel: 'Select a file',
      onPress: onChooseFile,
    },
  ];

  const skillOption: AttachMenuOption = {
    key: 'skills',
    label: 'Explore Tools',
    description: 'Browse on-device tools and mini-apps',
    icon: 'sparkles',
    accessibilityLabel: 'Explore assistant tools',
    onPress: onExploreSkills,
  };

  return (
    <View style={styles.container}>
      {/* 1. Slash Skills Auto-completion Bar */}
      {showSlashSuggestions && (
        <View
          style={[
            styles.slashSkillsContainer,
            {
              backgroundColor: theme.glassTintElevated,
              borderColor: theme.glassBorderStrong,
            },
          ]}
        >
          <View style={styles.slashSkillsHeader}>
            <Text style={[styles.slashSkillsTitle, { color: theme.textSecondary }]}>
              Built-in Offline Tools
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
          <View style={[styles.documentChip, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}>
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
        onStopGenerating={onStopGenerating}
        canSend={canSend}
        isGenerating={isGenerating}
        onAttach={() => setAttachMenuVisible(true)}
        isAttaching={isReadingDocument}
        onOpenVoice={onOpenVoice}
        keyboardVisible={keyboardVisible}
        placeholder="Message Kyvanta…"
      />

      {/* 4. Plus (+) ChatGPT / Gemini Style Bottom Sheet */}
      <Modal
        visible={attachMenuVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAttachMenuVisible(false)}
      >
        <View style={styles.attachMenuOverlay}>
          <Pressable
            style={styles.attachMenuBackdrop}
            onPress={() => setAttachMenuVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close attachment options"
          />
          <View
            style={[
              styles.attachMenuSheet,
              {
                backgroundColor: theme.glassTintElevated,
                borderColor: theme.glassBorderStrong,
                paddingBottom: Math.max(insets.bottom, DesignTokens.spacing.lg),
                overflow: 'hidden',
              },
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
            {/* Drag Handle */}
            <View style={styles.sheetHandleRow}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>

            {/* Quick Tiles Grid: Images (Gallery) & Files */}
            <View style={styles.quickTilesRow}>
              {quickTiles.map((tile) => (
                <TouchableOpacity
                  key={tile.key}
                  style={[
                    styles.quickTileCard,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                  onPress={() => {
                    triggerHaptic('light');
                    setAttachMenuVisible(false);
                    tile.onPress();
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={tile.accessibilityLabel}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                >
                  <View style={[styles.quickTileIconBox, { backgroundColor: theme.accentSoft }]}>
                    <AppIcon name={tile.icon} size={22} color={theme.accentPrimary} />
                  </View>
                  <Text style={[styles.quickTileLabel, { color: theme.textPrimary }]}>
                    {tile.label}
                  </Text>
                  <Text style={[styles.quickTileDesc, { color: theme.textSecondary }]}>
                    {tile.description}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Hairline Divider */}
            <View style={[styles.sheetDivider, { backgroundColor: theme.border }]} />

            {/* Explore Skills Row */}
            <TouchableOpacity
              style={styles.attachMenuRow}
              onPress={() => {
                triggerHaptic('light');
                setAttachMenuVisible(false);
                skillOption.onPress();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={skillOption.accessibilityLabel}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <View style={[styles.attachMenuIconBox, { backgroundColor: theme.accentSoft }]}>
                <AppIcon name={skillOption.icon} size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.attachMenuText}>
                <Text style={[styles.attachMenuLabel, { color: theme.textPrimary }]}>
                  {skillOption.label}
                </Text>
                <Text style={[styles.attachMenuDesc, { color: theme.textSecondary }]}>
                  {skillOption.description}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  attachMenuOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  attachMenuBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  attachMenuSheet: {
    borderTopLeftRadius: DesignTokens.borderRadius.xl,
    borderTopRightRadius: DesignTokens.borderRadius.xl,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    elevation: 16,
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
  },
  sheetHandleRow: {
    alignItems: 'center',
    paddingBottom: DesignTokens.spacing.md,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  quickTilesRow: {
    flexDirection: 'row',
    gap: DesignTokens.spacing.sm,
    marginBottom: DesignTokens.spacing.md,
  },
  quickTileCard: {
    flex: 1,
    minHeight: 96,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    padding: DesignTokens.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: DesignTokens.spacing.xs,
  },
  quickTileIconBox: {
    width: 44,
    height: 44,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  quickTileLabel: {
    ...Typography.bodyMedium,
    fontWeight: '600',
  },
  quickTileDesc: {
    ...Typography.caption,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: DesignTokens.spacing.sm,
  },
  attachMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: DesignTokens.spacing.xs,
    paddingVertical: DesignTokens.spacing.sm,
    gap: DesignTokens.spacing.md,
  },
  attachMenuIconBox: {
    width: 40,
    height: 40,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachMenuText: {
    flex: 1,
  },
  attachMenuLabel: {
    ...Typography.bodyMedium,
    fontWeight: '600',
  },
  attachMenuDesc: {
    ...Typography.caption,
    marginTop: 2,
  },
});
