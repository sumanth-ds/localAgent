import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { ScreenHeader } from '../../../shared/ui/Layout/ScreenHeader';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { AppButton } from '../../../presentation/components/AppButton';
import { extractDocumentText } from '../../../engine/documents/DocumentTextExtractor';
import { NotesSkill } from '../../../engine/skills/NotesSkill';
import { triggerHaptic } from '../../../shared/utils/haptics';

export interface AudioScribeScreenProps {
  onBack: () => void;
  onOpenLiveVoice: () => void;
  onSendToChat: (prompt: string) => void;
}

export const AudioScribeScreen: React.FC<AudioScribeScreenProps> = ({
  onBack,
  onOpenLiveVoice,
  onSendToChat,
}) => {
  const theme = useTheme();
  const [selectedFile, setSelectedFile] = useState<{ name: string; uri: string } | null>(null);
  const [transcript, setTranscript] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handlePickTranscriptOrAudio = async () => {
    triggerHaptic('selection');
    setStatusMessage(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/*', 'audio/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setSelectedFile({ name: asset.name, uri: asset.uri });

      const ext = asset.name.split('.').pop()?.toLowerCase() || '';
      if (['txt', 'md', 'srt', 'vtt', 'log'].includes(ext)) {
        const text = await extractDocumentText(asset.uri, asset.name, asset.size ?? undefined);
        setTranscript(text);
        setStatusMessage(`Loaded ${text.length} characters from ${asset.name}.`);
      } else {
        setStatusMessage(
          `Selected "${asset.name}". Use Live Dictation below or paste a transcript to summarize into structured meeting notes offline.`
        );
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not load file.');
    }
  };

  const handleSaveAsNote = async () => {
    const clean = transcript.trim();
    if (!clean) return;
    triggerHaptic('medium');
    const notesSkill = new NotesSkill();
    const res = await notesSkill.execute('create', {
      title: selectedFile ? `Scribe: ${selectedFile.name}` : `Voice Note ${new Date().toLocaleDateString()}`,
      content: clean,
    });
    setStatusMessage(res.message);
  };

  const handleSummarize = () => {
    const clean = transcript.trim();
    if (!clean) return;
    triggerHaptic('medium');
    onSendToChat(
      `Structure this transcript into a concise summary, key decisions, and action items:\n\n${clean}`
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Audio Scribe"
        subtitle="Offline transcription & meeting notes"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <GlassSurface style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <AppIcon name="mic" size={20} color={theme.accentPrimary} />
            <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
              Offline Voice & Transcript Studio
            </Text>
          </View>
          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            Dictate via Sherpa-ONNX offline speech recognition or import a transcript file to
            extract action items and save encrypted notes.
          </Text>
          <View style={styles.buttonRow}>
            <View style={styles.halfBtn}>
              <AppButton title="Live Voice" icon="mic" onPress={onOpenLiveVoice} />
            </View>
            <View style={styles.halfBtn}>
              <AppButton
                title="Import File"
                icon="file-text"
                variant="secondary"
                onPress={() => void handlePickTranscriptOrAudio()}
              />
            </View>
          </View>
        </GlassSurface>

        {statusMessage ? (
          <GlassSurface style={styles.statusCard}>
            <Text style={[styles.statusText, { color: theme.textSecondary }]}>{statusMessage}</Text>
          </GlassSurface>
        ) : null}

        <GlassSurface style={styles.editorCard}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>TRANSCRIPT / NOTES</Text>
          <TextInput
            value={transcript}
            onChangeText={setTranscript}
            placeholder="Paste or edit transcript text here..."
            placeholderTextColor={theme.textMuted}
            style={[styles.textArea, { color: theme.textPrimary }]}
            multiline
          />
          <View style={styles.buttonRow}>
            <View style={styles.halfBtn}>
              <AppButton
                title="Save to Notes"
                icon="file-text"
                variant="secondary"
                onPress={() => void handleSaveAsNote()}
                disabled={!transcript.trim()}
              />
            </View>
            <View style={styles.halfBtn}>
              <AppButton
                title="Summarize"
                icon="sparkles"
                onPress={handleSummarize}
                disabled={!transcript.trim()}
              />
            </View>
          </View>
        </GlassSurface>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.xxl,
  },
  heroCard: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.sm,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs + 2,
  },
  heroTitle: { ...Typography.cardTitle },
  heroSubtitle: { ...Typography.bodySmall, lineHeight: 19 },
  buttonRow: {
    flexDirection: 'row',
    gap: DesignTokens.spacing.sm,
  },
  halfBtn: { flex: 1 },
  statusCard: { padding: DesignTokens.spacing.md },
  statusText: { ...Typography.bodySmall },
  editorCard: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.sm,
  },
  sectionLabel: { ...Typography.caption, fontWeight: '700' },
  textArea: {
    ...Typography.body,
    minHeight: 160,
    textAlignVertical: 'top',
  },
});
