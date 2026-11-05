import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Platform,
} from 'react-native';
import { useTheme } from '../../../../constants/DesignTokens';
import { AppIcon } from '../../../components/AppIcon';
import { CalculatorSkill } from '../../../../engine/skills/CalculatorSkill';

interface CalculatorSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

interface CalcHistoryItem {
  id: string;
  expression: string;
  result: string;
  timestamp: number;
}

export const CalculatorSkillView: React.FC<CalculatorSkillViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [expression, setExpression] = useState('');
  const [currentResult, setCurrentResult] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<CalcHistoryItem[]>([
    { id: '1', expression: '18% of 4500', result: '810', timestamp: Date.now() - 60000 },
    { id: '2', expression: '250 * 1.18', result: '295', timestamp: Date.now() - 120000 },
  ]);

  const quickPresets = [
    '18% of 4500',
    '250 * 1.18',
    '(150 + 85) * 4',
    '4500 / 12',
    '2^8',
    '15% tip on 85',
  ];

  const handleCalculate = async (exprToRun?: string) => {
    const targetExpr = (exprToRun || expression).trim();
    if (!targetExpr) return;

    setErrorMessage(null);
    try {
      const calcSkill = new CalculatorSkill();
      const res = await calcSkill.execute('calculate', { expression: targetExpr });
      if (res.success && res.data !== undefined) {
        const resultStr = String(res.data.result ?? res.data);
        setCurrentResult(resultStr);
        setHistory((prev) => [
          {
            id: `${Date.now()}`,
            expression: targetExpr,
            result: resultStr,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 19),
        ]);
      } else {
        setErrorMessage(res.message || 'Calculation error');
        setCurrentResult(null);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Invalid expression');
      setCurrentResult(null);
    }
  };

  const handleSelectPreset = (preset: string) => {
    setExpression(preset);
    handleCalculate(preset);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.headerBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Back to skills"
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
            On-Device Calculator
          </Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            Deterministic, safe mathematical engine
          </Text>
        </View>
        {onOpenDetails && (
          <TouchableOpacity
            onPress={onOpenDetails}
            style={styles.headerBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Skill information"
          >
            <AppIcon name="info" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Main Display Card */}
        <View
          style={[
            styles.displayCard,
            { backgroundColor: theme.card, borderColor: theme.cardBorder },
          ]}
        >
          <Text style={[styles.expressionDisplay, { color: theme.textSecondary }]}>
            {expression || 'Enter an expression below...'}
          </Text>
          <Text
            style={[
              styles.resultDisplay,
              { color: currentResult !== null ? theme.accentPrimary : theme.textMuted },
            ]}
          >
            {currentResult !== null ? `= ${currentResult}` : '= 0'}
          </Text>
          {errorMessage ? (
            <Text style={[styles.errorText, { color: theme.accentDanger }]}>{errorMessage}</Text>
          ) : null}
        </View>

        {/* Input & Action */}
        <View
          style={[
            styles.inputCard,
            { backgroundColor: theme.card, borderColor: theme.cardBorder },
          ]}
        >
          <TextInput
            style={[
              styles.input,
              {
                color: theme.textPrimary,
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
              },
            ]}
            placeholder="Type expression (e.g. 18% of 500, 24*5, (10+2)/3)..."
            placeholderTextColor={theme.textMuted}
            value={expression}
            onChangeText={(text) => {
              setExpression(text);
              if (errorMessage) setErrorMessage(null);
            }}
            onSubmitEditing={() => handleCalculate()}
            returnKeyType="done"
          />

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.clearBtn, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}
              onPress={() => {
                setExpression('');
                setCurrentResult(null);
                setErrorMessage(null);
              }}
            >
              <Text style={[styles.clearBtnText, { color: theme.textSecondary }]}>Clear</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.primaryBtn,
                { backgroundColor: expression.trim() ? theme.accentPrimary : theme.chipBg },
              ]}
              onPress={() => handleCalculate()}
              disabled={!expression.trim()}
            >
              <AppIcon
                name="cpu"
                size={16}
                color={expression.trim() ? theme.primaryActionText : theme.textMuted}
              />
              <Text
                style={[
                  styles.primaryBtnText,
                  { color: expression.trim() ? theme.primaryActionText : theme.textMuted },
                ]}
              >
                Calculate
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick Presets */}
        <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
          Quick Examples & Operations
        </Text>
        <View style={styles.presetsWrap}>
          {quickPresets.map((preset) => (
            <TouchableOpacity
              key={preset}
              onPress={() => handleSelectPreset(preset)}
              style={[
                styles.presetChip,
                { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
              ]}
              activeOpacity={0.7}
            >
              <Text style={[styles.presetChipText, { color: theme.accentPrimary }]}>
                {preset}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Calculation History */}
        <View style={styles.historyHeader}>
          <Text style={[styles.sectionHeading, { color: theme.textSecondary, marginBottom: 0 }]}>
            Session History
          </Text>
          {history.length > 0 && (
            <TouchableOpacity onPress={() => setHistory([])}>
              <Text style={[styles.clearHistoryText, { color: theme.textMuted }]}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>

        {history.map((item) => (
          <TouchableOpacity
            key={item.id}
            onPress={() => {
              setExpression(item.expression);
              setCurrentResult(item.result);
            }}
            style={[
              styles.historyCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
            activeOpacity={0.7}
          >
            <View style={styles.historyLeft}>
              <Text style={[styles.historyExpr, { color: theme.textPrimary }]}>
                {item.expression}
              </Text>
            </View>
            <Text style={[styles.historyResult, { color: theme.accentSecondary }]}>
              = {item.result}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 12,
  },
  headerBtn: { padding: 4 },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  content: { padding: 16 },
  displayCard: {
    padding: 20,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 14,
    alignItems: 'flex-end',
    minHeight: 100,
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8 },
      android: { elevation: 1 },
    }),
  },
  expressionDisplay: { fontSize: 14, fontWeight: '500', marginBottom: 6 },
  resultDisplay: { fontSize: 28, fontWeight: '800' },
  errorText: { fontSize: 12, marginTop: 4 },
  inputCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
  },
  input: {
    fontSize: 15,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  btnRow: { flexDirection: 'row', gap: 10 },
  clearBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: { fontWeight: '600', fontSize: 13 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  sectionHeading: { fontSize: 13, fontWeight: '600', marginBottom: 10, paddingHorizontal: 4 },
  presetsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  presetChipText: { fontSize: 12, fontWeight: '600' },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  clearHistoryText: { fontSize: 12 },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8,
  },
  historyLeft: { flex: 1, marginRight: 12 },
  historyExpr: { fontSize: 14, fontWeight: '500' },
  historyResult: { fontSize: 15, fontWeight: '700' },
});
