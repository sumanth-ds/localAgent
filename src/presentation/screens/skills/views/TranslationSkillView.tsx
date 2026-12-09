import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { ClipboardService } from '../../../../shared/services/ClipboardService';
import { AppIcon } from '../../../components/AppIcon';
import { TranslationSkill } from '../../../../engine/skills/TranslationSkill';
import {
  detectLanguageOffline,
  TRANSLATOR_LANGUAGES,
} from '../../../../engine/skills/languageDetector';

export interface TranslationSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

const SOURCE_OPTIONS: readonly string[] = ['Auto', ...TRANSLATOR_LANGUAGES];

export const TranslationSkillView: React.FC<TranslationSkillViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const translationSkill = useMemo(() => new TranslationSkill(), []);

  const [sourceText, setSourceText] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState<string>('Auto');
  const [targetLanguage, setTargetLanguage] = useState<string>('Hindi');
  const [translatedText, setTranslatedText] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const detectedLanguage = useMemo(() => detectLanguageOffline(sourceText), [sourceText]);
  const effectiveSource =
    sourceLanguage === 'Auto' ? detectedLanguage ?? 'Auto' : sourceLanguage;

  const canTranslate = sourceText.trim().length > 0 && !isTranslating;

  const handleSwapLanguages = () => {
    triggerHaptic('selection');
    const nextTarget =
      effectiveSource !== 'Auto' ? effectiveSource : 'English';
    const nextSource = targetLanguage;
    setSourceLanguage(nextSource);
    setTargetLanguage(nextTarget);
    if (translatedText.trim().length > 0) {
      setSourceText(translatedText);
      setTranslatedText('');
    }
    setErrorMessage(null);
  };

  const handleTranslate = async () => {
    const trimmed = sourceText.trim();
    if (!trimmed) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    triggerHaptic('medium');
    setIsTranslating(true);
    setErrorMessage(null);
    setCopied(false);

    try {
      const result = await translationSkill.execute(
        'translate',
        {
          text: trimmed,
          sourceLanguage: effectiveSource === 'Auto' ? undefined : effectiveSource,
          targetLanguage,
        },
        {
          sessionId: 'skills-hub-translator',
          timestamp: Date.now(),
          isConfirmedByUser: true,
          contentRefinementAllowed: true,
          signal: controller.signal,
        },
      );

      if (controller.signal.aborted) return;

      if (result.success) {
        const data = result.data as { transformed?: string } | undefined;
        const output = data?.transformed?.trim() || result.message;
        setTranslatedText(output);
      } else {
        setErrorMessage(result.message || 'Translation failed.');
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMessage(err instanceof Error ? err.message : 'Translation failed.');
      }
    } finally {
      if (abortRef.current === controller) {
        setIsTranslating(false);
      }
    }
  };

  const handleCopyOutput = async () => {
    if (!translatedText) return;
    triggerHaptic('light');
    const res = await ClipboardService.copyText(translatedText);
    if (res.copied) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            onBack();
          }}
          style={styles.headerBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Back to skills"
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Translator</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            On-device language detection & translation
          </Text>
        </View>
        {onOpenDetails && (
          <TouchableOpacity
            onPress={() => {
              triggerHaptic('selection');
              onOpenDetails();
            }}
            style={styles.headerBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Skill information"
          >
            <AppIcon name="info" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Language Selector Bar */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.cardBorder },
          ]}
        >
          <View style={styles.langHeaderRow}>
            <View style={styles.langSummaryBox}>
              <Text style={[styles.langRoleLabel, { color: theme.textMuted }]}>
                {sourceLanguage === 'Auto' ? 'DETECTED LANGUAGE' : 'SOURCE LANGUAGE'}
              </Text>
              <Text style={[styles.langValueText, { color: theme.textPrimary }]}>
                {sourceLanguage === 'Auto'
                  ? detectedLanguage
                    ? `${detectedLanguage} (Auto)`
                    : 'Auto-detect'
                  : sourceLanguage}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleSwapLanguages}
              style={[
                styles.swapBtn,
                { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Swap source and target languages"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon name="refresh" size={16} color={theme.accentPrimary} />
            </TouchableOpacity>

            <View style={[styles.langSummaryBox, styles.langSummaryRight]}>
              <Text style={[styles.langRoleLabel, { color: theme.textMuted }]}>
                TRANSLATE TO
              </Text>
              <Text style={[styles.langValueText, { color: theme.accentPrimary }]}>
                {targetLanguage}
              </Text>
            </View>
          </View>

          <Text style={[styles.chipSectionLabel, { color: theme.textSecondary }]}>
            Source Language
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipScroll}
          >
            {SOURCE_OPTIONS.map((lang) => {
              const selected = sourceLanguage === lang;
              return (
                <TouchableOpacity
                  key={`src-${lang}`}
                  onPress={() => {
                    triggerHaptic('selection');
                    setSourceLanguage(lang);
                  }}
                  style={[
                    styles.langChip,
                    {
                      backgroundColor: selected ? theme.activeTabBg : theme.chipBg,
                      borderColor: selected ? theme.accentPrimary : theme.chipBorder,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Source language ${lang}`}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      { color: selected ? theme.accentPrimary : theme.textSecondary },
                    ]}
                  >
                    {lang}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[styles.chipSectionLabel, { color: theme.textSecondary }]}>
            Target Language
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipScroll}
          >
            {TRANSLATOR_LANGUAGES.map((lang) => {
              const selected = targetLanguage === lang;
              return (
                <TouchableOpacity
                  key={`tgt-${lang}`}
                  onPress={() => {
                    triggerHaptic('selection');
                    setTargetLanguage(lang);
                  }}
                  style={[
                    styles.langChip,
                    {
                      backgroundColor: selected ? theme.activeTabBg : theme.chipBg,
                      borderColor: selected ? theme.accentPrimary : theme.chipBorder,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Target language ${lang}`}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      { color: selected ? theme.accentPrimary : theme.textSecondary },
                    ]}
                  >
                    {lang}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Source Input Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.cardBorder },
          ]}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.detectedPillRow}>
              <AppIcon name="globe" size={14} color={theme.accentPrimary} />
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>
                {detectedLanguage ? `Detected: ${detectedLanguage}` : 'Enter Text'}
              </Text>
            </View>
            {sourceText.length > 0 && (
              <TouchableOpacity
                onPress={() => {
                  triggerHaptic('light');
                  abortRef.current?.abort();
                  setIsTranslating(false);
                  setSourceText('');
                  setTranslatedText('');
                  setErrorMessage(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear source text"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon name="close" size={16} color={theme.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TextInput
            style={[
              styles.textArea,
              {
                color: theme.textPrimary,
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
              },
            ]}
            placeholder="Type or paste text to translate..."
            placeholderTextColor={theme.textMuted}
            value={sourceText}
            onChangeText={(txt) => {
              setSourceText(txt);
              if (errorMessage) setErrorMessage(null);
            }}
            multiline
          />

          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { backgroundColor: canTranslate ? theme.accentPrimary : theme.chipBg },
            ]}
            onPress={() => {
              void handleTranslate();
            }}
            disabled={!canTranslate}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Translate to ${targetLanguage}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {isTranslating ? (
              <ActivityIndicator size="small" color={theme.primaryActionText} />
            ) : (
              <AppIcon
                name="sparkles"
                size={16}
                color={canTranslate ? theme.primaryActionText : theme.textMuted}
              />
            )}
            <Text
              style={[
                styles.primaryBtnText,
                { color: canTranslate ? theme.primaryActionText : theme.textMuted },
              ]}
            >
              {isTranslating ? 'Translating...' : `Translate to ${targetLanguage}`}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Error Banner */}
        {errorMessage && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: theme.accentDanger },
            ]}
          >
            <View style={styles.errorRow}>
              <AppIcon name="alert" size={16} color={theme.accentDanger} />
              <Text style={[styles.errorText, { color: theme.accentDanger }]}>
                {errorMessage}
              </Text>
            </View>
          </View>
        )}

        {/* Translated Output Card */}
        {translatedText.length > 0 && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.cardTopRow}>
              <Text style={[styles.cardHeading, { color: theme.accentPrimary }]}>
                {targetLanguage} Translation
              </Text>
              <TouchableOpacity
                onPress={() => {
                  void handleCopyOutput();
                }}
                style={[
                  styles.copyBtn,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Copy translated text"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name={copied ? 'check' : 'copy'}
                  size={14}
                  color={copied ? theme.accentSecondary : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.copyBtnText,
                    { color: copied ? theme.accentSecondary : theme.textSecondary },
                  ]}
                >
                  {copied ? 'Copied' : 'Copy'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.outputText, { color: theme.textPrimary }]} selectable>
              {translatedText}
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm + 6,
    paddingBottom: DesignTokens.spacing.sm + 2,
    gap: DesignTokens.spacing.sm + 4,
  },
  headerBtn: { padding: DesignTokens.spacing.xs },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  scrollContent: { padding: DesignTokens.spacing.md, paddingBottom: DesignTokens.spacing.xl },
  card: {
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.xl,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.sm + 6,
    ...Platform.select({
      ios: {
        shadowColor: DesignTokens.colors.backgroundDark,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: { elevation: 1 },
    }),
  },
  langHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: DesignTokens.spacing.sm + 4,
    gap: DesignTokens.spacing.sm,
  },
  langSummaryBox: { flex: 1 },
  langSummaryRight: { alignItems: 'flex-end' },
  langRoleLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  langValueText: { fontSize: 15, fontWeight: '700', marginTop: 2 },
  swapBtn: {
    width: 38,
    height: 38,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: DesignTokens.spacing.xs + 2,
    marginTop: DesignTokens.spacing.xs,
  },
  chipScroll: {
    gap: DesignTokens.spacing.xs + 2,
    paddingBottom: DesignTokens.spacing.xs + 2,
  },
  langChip: {
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.xs + 2,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  langChipText: { fontSize: 12, fontWeight: '600' },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: DesignTokens.spacing.sm,
  },
  detectedPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs + 2,
  },
  cardHeading: { fontSize: 14, fontWeight: '700' },
  textArea: {
    fontSize: 14,
    minHeight: 100,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm + 2,
    marginBottom: DesignTokens.spacing.sm + 4,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.sm + 4,
    borderRadius: DesignTokens.borderRadius.md + 2,
    gap: DesignTokens.spacing.sm,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
  },
  errorText: { flex: 1, fontSize: 13, fontWeight: '500' },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
    paddingHorizontal: DesignTokens.spacing.sm + 2,
    paddingVertical: DesignTokens.spacing.xs + 1,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  copyBtnText: { fontSize: 12, fontWeight: '600' },
  outputText: { fontSize: 15, lineHeight: 22 },
});
