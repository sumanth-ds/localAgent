import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Image,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { ScreenHeader } from '../../../shared/ui/Layout/ScreenHeader';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { AppButton } from '../../../presentation/components/AppButton';
import { extractDocumentText } from '../../../engine/documents/DocumentTextExtractor';
import { triggerHaptic } from '../../../shared/utils/haptics';

export interface AskImageScreenProps {
  onBack: () => void;
  onSendToChat: (prompt: string) => void;
}

const QUICK_PROMPTS = [
  'Summarize the key information in this image',
  'Extract all dates, amounts, and action items',
  'Rewrite this cleanly as bullet points',
];

export const AskImageScreen: React.FC<AskImageScreenProps> = ({ onBack, onSendToChat }) => {
  const theme = useTheme();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [extractedText, setExtractedText] = useState<string>('');
  const [question, setQuestion] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePickImage = async (useCamera: boolean) => {
    triggerHaptic('selection');
    setErrorMsg(null);
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        setErrorMsg(
          useCamera
            ? 'Camera permission is required to capture an image.'
            : 'Photos & Media permission is required to select an image.'
        );
        return;
      }

      const result = useCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const name = asset.fileName || asset.uri.split('/').pop() || `image-${Date.now()}.jpg`;

      setImageUri(asset.uri);
      setImageName(name);
      setExtractedText('');
      setIsExtracting(true);

      const text = await extractDocumentText(asset.uri, name, asset.fileSize ?? undefined);
      setExtractedText(text);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Local OCR extraction failed.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAsk = (customQuestion?: string) => {
    const q = (customQuestion ?? question).trim() || 'Explain and summarize the text in this image.';
    if (!extractedText) return;
    triggerHaptic('medium');
    onSendToChat(`${q}\n\nExtracted text from ${imageName || 'image'}:\n${extractedText}`);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Ask Image"
        subtitle="100% offline visual OCR & Q&A"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.pickerRow}>
          <View style={styles.pickerBtn}>
            <AppButton
              title="Gallery"
              icon="image"
              variant="secondary"
              onPress={() => void handlePickImage(false)}
            />
          </View>
          <View style={styles.pickerBtn}>
            <AppButton
              title="Camera"
              icon="maximize"
              variant="secondary"
              onPress={() => void handlePickImage(true)}
            />
          </View>
        </View>

        {imageUri ? (
          <GlassSurface style={styles.previewCard}>
            <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="contain" />
            <Text style={[styles.fileName, { color: theme.textSecondary }]} numberOfLines={1}>
              {imageName}
            </Text>
          </GlassSurface>
        ) : (
          <GlassSurface style={styles.emptyCard}>
            <AppIcon name="maximize" size={28} color={theme.accentPrimary} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              Select or capture an image
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              Text is extracted locally on-device with zero cloud uploads.
            </Text>
          </GlassSurface>
        )}

        {isExtracting ? (
          <GlassSurface style={styles.statusCard}>
            <ActivityIndicator color={theme.accentPrimary} />
            <Text style={[styles.statusText, { color: theme.textSecondary }]}>
              Running local OCR on-device...
            </Text>
          </GlassSurface>
        ) : null}

        {errorMsg ? (
          <GlassSurface style={[styles.statusCard, { borderColor: theme.accentDanger }]}>
            <AppIcon name="alert" size={18} color={theme.accentDanger} />
            <Text style={[styles.statusText, { color: theme.accentDanger }]}>{errorMsg}</Text>
          </GlassSurface>
        ) : null}

        {extractedText ? (
          <>
            <GlassSurface style={styles.ocrCard}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                EXTRACTED TEXT ({extractedText.length} CHARS)
              </Text>
              <Text style={[styles.ocrText, { color: theme.textPrimary }]} numberOfLines={8}>
                {extractedText}
              </Text>
            </GlassSurface>

            <View style={styles.chipsWrap}>
              {QUICK_PROMPTS.map((prompt) => (
                <Pressable
                  key={prompt}
                  onPress={() => handleAsk(prompt)}
                  style={[
                    styles.chip,
                    { backgroundColor: theme.accentSoft, borderColor: theme.border },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={prompt}
                >
                  <Text style={[styles.chipText, { color: theme.accentPrimary }]}>{prompt}</Text>
                </Pressable>
              ))}
            </View>

            <GlassSurface style={styles.askCard}>
              <TextInput
                value={question}
                onChangeText={setQuestion}
                placeholder="Ask a question about this image..."
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.textPrimary }]}
                multiline
              />
              <AppButton title="Analyze with Local AI" icon="sparkles" onPress={() => handleAsk()} />
            </GlassSurface>
          </>
        ) : null}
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
  pickerRow: {
    flexDirection: 'row',
    gap: DesignTokens.spacing.sm,
  },
  pickerBtn: {
    flex: 1,
  },
  emptyCard: {
    padding: DesignTokens.spacing.xl,
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
  },
  emptyTitle: { ...Typography.cardTitle },
  emptySubtitle: { ...Typography.bodySmall, textAlign: 'center' },
  previewCard: {
    padding: DesignTokens.spacing.sm,
    gap: DesignTokens.spacing.xs,
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: DesignTokens.borderRadius.md,
  },
  fileName: { ...Typography.caption, textAlign: 'center' },
  statusCard: {
    padding: DesignTokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
  },
  statusText: { ...Typography.bodySmall, flex: 1 },
  ocrCard: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.xs,
  },
  sectionLabel: { ...Typography.caption, fontWeight: '700' },
  ocrText: { ...Typography.bodySmall, lineHeight: 20 },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.xs,
  },
  chip: {
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: DesignTokens.spacing.xs + 2,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  chipText: { ...Typography.caption, fontWeight: '600' },
  askCard: {
    padding: DesignTokens.spacing.md,
    gap: DesignTokens.spacing.sm,
  },
  input: {
    ...Typography.body,
    minHeight: 64,
    textAlignVertical: 'top',
  },
});
