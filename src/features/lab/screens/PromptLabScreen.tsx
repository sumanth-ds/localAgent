import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { ScreenHeader } from '../../../shared/ui/Layout/ScreenHeader';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppButton } from '../../../shared/ui/Button/AppButton';
import {
  DEFAULT_PROMPT_LAB_PARAMS,
  validatePromptLabParams,
  type PromptLabParams,
} from '../PromptLabConfig';
import { parseThinkingResponse } from '../../../engine/ai/ThinkingTraceParser';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';

export interface PromptLabScreenProps {
  onBack: () => void;
}

export const PromptLabScreen: React.FC<PromptLabScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const [params, setParams] = useState<PromptLabParams>(DEFAULT_PROMPT_LAB_PARAMS);
  const [prompt, setPrompt] = useState('Explain how on-device quantization works in 3 sentences.');
  const [output, setOutput] = useState('');
  const [thought, setThought] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const lastTtftMs = useInferenceTelemetryStore((s) => s.lastTtftMs);
  const lastTokensPerSecond = useInferenceTelemetryStore((s) => s.lastTokensPerSecond);

  const adjustNumber = (key: 'temperature' | 'topK' | 'topP', delta: number) => {
    setParams((prev) => {
      const next = { ...prev, [key]: Number((prev[key] + delta).toFixed(2)) };
      const check = validatePromptLabParams(next);
      return check.ok ? check.data : prev;
    });
  };

  const handleRun = async () => {
    const validated = validatePromptLabParams(params);
    if (!validated.ok) {
      setErrorMsg(validated.error);
      return;
    }
    if (!prompt.trim() || running) return;

    setErrorMsg(null);
    setRunning(true);
    setOutput('');
    setThought('');

    try {
      const runtime = RuntimeFactory.getRuntime();
      if (!runtime.isReady()) {
        const initialized = await runtime.initialize();
        if (!initialized) {
          throw new Error(
            runtime.getLastError() || 'Model engine could not be initialized. Check Settings → AI model.'
          );
        }
      }
      let raw = '';
      const fullPrompt = validated.data.systemPrompt.trim()
        ? `${validated.data.systemPrompt.trim()}\n\nUser: ${prompt.trim()}`
        : prompt.trim();
      const reply = await runtime.generate(fullPrompt, {
        maxTokens: validated.data.maxTokens,
        temperature: validated.data.temperature,
        topP: validated.data.topP,
        onToken: (token: string) => {
          raw += token;
          const parsed = parseThinkingResponse(raw, { isStreaming: true });
          setThought(parsed.thought);
          setOutput(parsed.answer);
        },
      });

      const finalParsed = parseThinkingResponse(reply || raw, { isStreaming: false });
      setThought(finalParsed.thought);
      setOutput(finalParsed.answer || reply);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Prompt Lab run failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Prompt Lab" subtitle="Single-turn parameter sandbox" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <GlassSurface style={styles.card}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Sampling Parameters</Text>
          <View style={styles.paramRow}>
            <Text style={[styles.paramLabel, { color: theme.textSecondary }]}>
              Temperature: {params.temperature.toFixed(2)}
            </Text>
            <View style={styles.stepperRow}>
              <AppButton title="-" size="small" variant="secondary" onPress={() => adjustNumber('temperature', -0.1)} />
              <AppButton title="+" size="small" variant="secondary" onPress={() => adjustNumber('temperature', 0.1)} />
            </View>
          </View>
          <View style={styles.paramRow}>
            <Text style={[styles.paramLabel, { color: theme.textSecondary }]}>
              Top-K: {params.topK}
            </Text>
            <View style={styles.stepperRow}>
              <AppButton title="-" size="small" variant="secondary" onPress={() => adjustNumber('topK', -5)} />
              <AppButton title="+" size="small" variant="secondary" onPress={() => adjustNumber('topK', 5)} />
            </View>
          </View>
          <View style={styles.paramRow}>
            <Text style={[styles.paramLabel, { color: theme.textSecondary }]}>
              Top-P: {params.topP.toFixed(2)}
            </Text>
            <View style={styles.stepperRow}>
              <AppButton title="-" size="small" variant="secondary" onPress={() => adjustNumber('topP', -0.05)} />
              <AppButton title="+" size="small" variant="secondary" onPress={() => adjustNumber('topP', 0.05)} />
            </View>
          </View>
        </GlassSurface>

        <GlassSurface style={styles.card}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>System Prompt</Text>
          <TextInput
            value={params.systemPrompt}
            onChangeText={(systemPrompt) => setParams((prev) => ({ ...prev, systemPrompt }))}
            multiline
            style={[
              styles.input,
              {
                color: theme.textPrimary,
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
              },
            ]}
            placeholderTextColor={theme.textMuted}
          />
          <Text style={[styles.sectionTitle, { color: theme.textPrimary, marginTop: DesignTokens.spacing.md }]}>
            Test Prompt
          </Text>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            multiline
            style={[
              styles.input,
              {
                color: theme.textPrimary,
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
              },
            ]}
            placeholderTextColor={theme.textMuted}
          />
          <View style={styles.runButtonWrap}>
            <AppButton
              title={running ? 'Generating…' : 'Run Offline'}
              icon="play"
              loading={running}
              onPress={() => void handleRun()}
            />
          </View>
        </GlassSurface>

        {errorMsg ? (
          <Text style={[styles.errorText, { color: theme.accentDanger }]}>{errorMsg}</Text>
        ) : null}

        {(output.length > 0 || thought.length > 0) && (
          <GlassSurface style={styles.card}>
            <View style={styles.telemetryRow}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Output</Text>
              <Text style={[styles.telemetryText, { color: theme.textMuted }]}>
                TTFT {Math.round(lastTtftMs ?? 0)}ms • {(lastTokensPerSecond ?? 0).toFixed(1)} tok/s
              </Text>
            </View>
            {thought.length > 0 && (
              <Text style={[styles.thoughtPreview, { color: theme.textSecondary }]}>
                Thought: {thought}
              </Text>
            )}
            <Text style={[styles.outputText, { color: theme.textPrimary }]}>{output}</Text>
          </GlassSurface>
        )}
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
  card: {
    padding: DesignTokens.spacing.md,
  },
  sectionTitle: {
    ...Typography.cardTitle,
    marginBottom: DesignTokens.spacing.sm,
  },
  paramRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: DesignTokens.spacing.sm,
  },
  paramLabel: {
    ...Typography.bodyMedium,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: DesignTokens.spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    padding: DesignTokens.spacing.sm + 4,
    minHeight: 72,
    textAlignVertical: 'top',
    ...Typography.bodyMedium,
  },
  runButtonWrap: {
    marginTop: DesignTokens.spacing.md,
  },
  errorText: {
    ...Typography.bodySmall,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  telemetryText: {
    ...Typography.caption,
  },
  thoughtPreview: {
    ...Typography.bodySmall,
    marginBottom: DesignTokens.spacing.sm,
  },
  outputText: {
    ...Typography.body,
    lineHeight: 22,
  },
});
