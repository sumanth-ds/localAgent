import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { LocalCrashReporter } from '../../engine/diagnostics/LocalCrashReporter';
import { Logger } from '../../engine/diagnostics/Logger';
import { PIIRedactor } from '../../engine/privacy/PIIRedactor';
import { DarkTheme, spacing, borderRadius, Typography } from '../../shared/theme';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  crashId: string | null;
}

/**
 * Production Local Error Boundary (ARC-012, SEC-005).
 * Catches unhandled UI rendering exceptions, records them locally to the
 * offline LocalCrashReporter with strict PII sanitization, and displays
 * an accessible fallback view without crashing the app process.
 */
export class LocalErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      crashId: null,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const rawMsg = error instanceof Error ? error.message : String(error);
    const sanitizedMsg = PIIRedactor.redactText(rawMsg);
    return {
      hasError: true,
      errorMessage: sanitizedMsg || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const report = LocalCrashReporter.getInstance().recordCrash(error, {
      component: 'ReactUI_ErrorBoundary',
      fatal: false,
      handled: true,
    });

    this.setState({
      crashId: report.crashId,
    });

    if (__DEV__) {
      Logger.warn('LocalErrorBoundary', 'Captured render error', {
        errorMessage: report.errorMessage,
        componentStack: errorInfo.componentStack
          ? PIIRedactor.redactText(errorInfo.componentStack)
          : undefined,
      });
    }
  }

  handleReset = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      crashId: null,
    });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <View style={styles.container}>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>⚠️</Text>
            </View>

            <Text style={styles.title}>Something Went Wrong</Text>

            <Text style={styles.subtitle}>
              The assistant encountered an unexpected error. Your conversation and memory data
              remain securely stored on this device.
            </Text>

            <View style={styles.errorBox}>
              <Text style={styles.errorLabel}>Sanitized Diagnostic Error:</Text>
              <Text style={styles.errorText} numberOfLines={4}>
                {this.state.errorMessage}
              </Text>
              {this.state.crashId ? (
                <Text style={styles.crashIdText}>Ref: {this.state.crashId}</Text>
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.resetButton}
              onPress={this.handleReset}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Reload interface"
            >
              <Text style={styles.resetButtonText}>Reload Interface</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DarkTheme.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    maxWidth: 480,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: DarkTheme.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  iconText: {
    fontSize: 32,
  },
  title: {
    ...Typography.titleLarge,
    color: DarkTheme.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  subtitle: {
    ...Typography.bodyMedium,
    color: DarkTheme.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  errorBox: {
    width: '100%',
    backgroundColor: DarkTheme.surface,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: DarkTheme.border,
    marginBottom: spacing.xl,
  },
  errorLabel: {
    ...Typography.caption,
    color: DarkTheme.textMuted,
    marginBottom: spacing.xs,
    textTransform: 'uppercase',
  },
  errorText: {
    ...Typography.bodySmall,
    color: DarkTheme.textPrimary,
    fontFamily: 'monospace',
  },
  crashIdText: {
    ...Typography.caption,
    color: DarkTheme.textMuted,
    marginTop: spacing.xs,
  },
  resetButton: {
    backgroundColor: DarkTheme.accentPrimary,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.md,
    width: '100%',
    alignItems: 'center',
  },
  resetButtonText: {
    ...Typography.labelLarge,
    color: DarkTheme.primaryActionText,
  },
});
