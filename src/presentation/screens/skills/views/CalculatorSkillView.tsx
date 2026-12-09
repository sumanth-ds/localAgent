import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { CalculatorSkill } from '../../../../engine/skills/CalculatorSkill';
import { Logger } from '../../../../engine/diagnostics/Logger';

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

interface KeyConfig {
  label: string;
  value?: string;
  type: 'number' | 'operator' | 'function' | 'backspace' | 'equals';
}

const KEYPAD_ROWS: KeyConfig[][] = [
  [
    { label: 'C', type: 'function' },
    { label: '( )', type: 'function' },
    { label: '%', value: '%', type: 'function' },
    { label: '÷', value: '/', type: 'operator' },
  ],
  [
    { label: '7', type: 'number' },
    { label: '8', type: 'number' },
    { label: '9', type: 'number' },
    { label: '×', value: '*', type: 'operator' },
  ],
  [
    { label: '4', type: 'number' },
    { label: '5', type: 'number' },
    { label: '6', type: 'number' },
    { label: '−', value: '-', type: 'operator' },
  ],
  [
    { label: '1', type: 'number' },
    { label: '2', type: 'number' },
    { label: '3', type: 'number' },
    { label: '+', value: '+', type: 'operator' },
  ],
  [
    { label: '0', type: 'number' },
    { label: '.', type: 'number' },
    { label: '⌫', type: 'backspace' },
    { label: '=', type: 'equals' },
  ],
];

const SCIENTIFIC_KEYS: { label: string; insert: string }[] = [
  { label: 'xʸ', insert: '^' },
  { label: '√', insert: 'sqrt(' },
  { label: 'π', insert: '3.14159' },
  { label: '00', insert: '00' },
];

export const CalculatorSkillView: React.FC<CalculatorSkillViewProps> = ({
  onBack,
  onOpenDetails,
}) => {
  const theme = useTheme();
  const [expression, setExpression] = useState('');
  const [currentResult, setCurrentResult] = useState<string>('0');
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<CalcHistoryItem[]>([]);

  const calcSkill = useMemo(() => new CalculatorSkill(), []);

  // Quick Evaluate helper
  const tryLiveCalculate = async (expr: string) => {
    if (!expr.trim()) {
      setCurrentResult('0');
      return;
    }
    try {
      const sanitized = expr
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/−/g, '-')
        .replace(/sqrt\(([^)]+)\)/g, '($1**0.5)');
      
      const res = await calcSkill.execute('calculate', { expression: sanitized });
      if (res.success && res.data) {
        const val = String(res.data.result ?? res.data);
        setCurrentResult(val);
      }
    } catch (e) {
      Logger.debug('CalculatorSkillView', 'Intermediate calculation preview threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      // Don't show error during intermediate typing
    }
  };

  const handleKeyPress = async (key: KeyConfig) => {
    let nextExpr = expression;

    if (key.type === 'function') {
      if (key.label === 'C') {
        setExpression('');
        setCurrentResult('0');
        return;
      }
      if (key.label === '( )') {
        const openCount = (expression.match(/\(/g) || []).length;
        const closeCount = (expression.match(/\)/g) || []).length;
        const lastChar = expression.slice(-1);
        if (openCount > closeCount && /[0-9)]/.test(lastChar)) {
          nextExpr = expression + ')';
        } else if (/[0-9)]/.test(lastChar)) {
          nextExpr = expression + '×(';
        } else {
          nextExpr = expression + '(';
        }
      } else if (key.label === '%') {
        nextExpr = expression + '%';
      }
    } else if (key.type === 'backspace') {
      nextExpr = expression.slice(0, -1);
    } else if (key.type === 'equals') {
      if (!expression.trim()) return;
      try {
        const sanitized = expression
          .replace(/×/g, '*')
          .replace(/÷/g, '/')
          .replace(/−/g, '-')
          .replace(/sqrt\(([^)]+)\)/g, '($1**0.5)');

        const res = await calcSkill.execute('calculate', { expression: sanitized });
        if (res.success && res.data) {
          const finalResult = String(res.data.result ?? res.data);
          setCurrentResult(finalResult);
          setHistory((prev) => [
            {
              id: `${Date.now()}`,
              expression,
              result: finalResult,
              timestamp: Date.now(),
            },
            ...prev.slice(0, 19),
          ]);
          setExpression(finalResult);
        }
      } catch (e) {
        Logger.debug('CalculatorSkillView', 'Equals evaluation threw', {
          error: e instanceof Error ? e.message : String(e),
        });
        setCurrentResult('Error');
      }
      return;
    } else if (key.type === 'operator') {
      const op = key.label;
      const lastChar = expression.slice(-1);
      if (['+', '−', '×', '÷'].includes(lastChar)) {
        nextExpr = expression.slice(0, -1) + op;
      } else if (expression.length > 0) {
        nextExpr = expression + op;
      }
    } else if (key.type === 'number') {
      if (key.label === '.' && expression.endsWith('.')) return;
      nextExpr = expression + key.label;
    }

    setExpression(nextExpr);
    tryLiveCalculate(nextExpr);
  };

  const handleScientificInsert = (insert: string) => {
    const nextExpr = expression + insert;
    setExpression(nextExpr);
    tryLiveCalculate(nextExpr);
  };

  const restoreHistory = (item: CalcHistoryItem) => {
    setExpression(item.expression);
    setCurrentResult(item.result);
    setShowHistory(false);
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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Calculator</Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('selection');
            setShowHistory(!showHistory);
          }}
          style={[
            styles.historyToggleBtn,
            { backgroundColor: showHistory ? theme.activeTabBg : theme.chipBg },
          ]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Toggle history"
        >
          <AppIcon
            name="history"
            size={18}
            color={showHistory ? theme.accentPrimary : theme.textSecondary}
          />
        </TouchableOpacity>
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

      {/* Main Display Area */}
      <View
        style={[
          styles.displayScreen,
          {
            backgroundColor: theme.card,
            borderColor: theme.cardBorder,
          },
        ]}
      >
        <Text style={[styles.formulaText, { color: theme.textSecondary }]} numberOfLines={2}>
          {expression || ' '}
        </Text>
        <Text
          style={[
            styles.resultText,
            { color: theme.textPrimary },
            currentResult.length > 9 ? { fontSize: 32 } : undefined,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {currentResult}
        </Text>
      </View>

      {/* History Drawer Overlay */}
      {showHistory ? (
        <View style={[styles.historyContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.historyTop}>
            <Text style={[styles.historyHeading, { color: theme.textPrimary }]}>Calculation History</Text>
            {history.length > 0 && (
              <TouchableOpacity
                onPress={() => setHistory([])}
                accessibilityRole="button"
                accessibilityLabel="Clear all history"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.clearText, { color: theme.accentDanger }]}>Clear All</Text>
              </TouchableOpacity>
            )}
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {history.length === 0 ? (
              <Text style={[styles.emptyHistory, { color: theme.textMuted }]}>No calculations yet</Text>
            ) : (
              history.map((h) => (
                <TouchableOpacity
                  key={h.id}
                  style={[styles.historyItem, { borderColor: theme.border }]}
                  onPress={() => restoreHistory(h)}
                  accessibilityRole="button"
                  accessibilityLabel={`Restore calculation: ${h.expression} equals ${h.result}`}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={[styles.historyExpr, { color: theme.textSecondary }]}>{h.expression}</Text>
                  <Text style={[styles.historyRes, { color: theme.accentPrimary }]}>= {h.result}</Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      ) : null}

      {/* Scientific Quick Bar */}
      <View style={styles.sciBar}>
        {SCIENTIFIC_KEYS.map((k) => (
          <TouchableOpacity
            key={k.label}
            style={[styles.sciBtn, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}
            onPress={() => handleScientificInsert(k.insert)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Insert function ${k.label}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.sciBtnText, { color: theme.textSecondary }]}>{k.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Real Keypad Grid */}
      <View style={styles.keypad}>
        {KEYPAD_ROWS.map((row, rIdx) => (
          <View key={`row-${rIdx}`} style={styles.keypadRow}>
            {row.map((k) => {
              const isOperator = k.type === 'operator';
              const isEquals = k.type === 'equals';
              const isFunc = k.type === 'function' || k.type === 'backspace';

              let btnBg = theme.surface;
              let btnTextColor = theme.textPrimary;

              if (isEquals) {
                btnBg = theme.accentPrimary;
                btnTextColor = theme.primaryActionText;
              } else if (isOperator) {
                btnBg = theme.chipBg;
                btnTextColor = theme.accentPrimary;
              } else if (isFunc) {
                btnBg = theme.chipBg;
                btnTextColor = theme.textSecondary;
              }

              return (
                <TouchableOpacity
                  key={k.label}
                  style={[
                    styles.keyBtn,
                    {
                      backgroundColor: btnBg,
                      borderColor: isEquals
                        ? theme.accentPrimary
                        : isOperator || isFunc
                          ? theme.chipBorder
                          : theme.border,
                    },
                  ]}
                  onPress={() => handleKeyPress(k)}
                  activeOpacity={0.65}
                  accessibilityRole="button"
                  accessibilityLabel={k.label === '⌫' ? 'Backspace' : k.label === '=' ? 'Calculate result' : `Key ${k.label}`}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                >
                  <Text
                    style={[
                      styles.keyText,
                      { color: btnTextColor },
                      isEquals ? { fontWeight: '800', fontSize: 26 } : undefined,
                    ]}
                  >
                    {k.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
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
  historyToggleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  displayScreen: {
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderRadius: 24,
    borderWidth: 1,
    minHeight: 120,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    ...Platform.select({
      ios: { shadowColor: DesignTokens.colors.backgroundDark, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8 },
      android: { elevation: 1 },
    }),
  },
  formulaText: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 8,
    textAlign: 'right',
  },
  resultText: {
    fontSize: 42,
    fontWeight: '800',
    textAlign: 'right',
    letterSpacing: -0.5,
  },
  sciBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 8,
  },
  sciBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sciBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  keypad: {
    flex: 1,
    paddingHorizontal: 16,
    paddingBottom: Platform.OS === 'ios' ? 24 : 14,
    justifyContent: 'space-between',
    gap: 8,
  },
  keypadRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  keyBtn: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: DesignTokens.colors.backgroundDark, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4 },
      android: { elevation: 0 },
    }),
  },
  keyText: {
    fontSize: 22,
    fontWeight: '600',
  },
  historyContainer: {
    position: 'absolute',
    top: 70,
    left: 16,
    right: 16,
    maxHeight: 280,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    zIndex: 100,
    ...Platform.select({
      ios: { shadowColor: DesignTokens.colors.backgroundDark, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 16 },
      android: { elevation: 6 },
    }),
  },
  historyTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150, 150, 150, 0.2)',
  },
  historyHeading: { fontSize: 14, fontWeight: '700' },
  clearText: { fontSize: 12, fontWeight: '600' },
  emptyHistory: { fontSize: 13, textAlign: 'center', marginVertical: 20 },
  historyItem: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  historyExpr: { fontSize: 13 },
  historyRes: { fontSize: 15, fontWeight: '700', marginTop: 2 },
});
