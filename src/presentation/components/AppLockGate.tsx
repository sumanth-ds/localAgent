import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, AppState } from 'react-native';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import { hydrateConversationStore, useConversationStore } from '../../state/useConversationStore';
import { hydrateMemoryStore, useMemoryStore } from '../../state/useMemoryStore';
import { useTheme, Typography, DesignTokens } from '../../shared/theme';
import { AppIcon } from './AppIcon';

interface AppLockGateProps {
  children: React.ReactNode;
}

export const AppLockGate: React.FC<AppLockGateProps> = ({ children }) => {
  const theme = useTheme();
  const conversationsHydrated = useConversationStore((state) => state.hydrated);
  const memoriesHydrated = useMemoryStore((state) => state.hydrated);
  const memoryStorageError = useMemoryStore((state) => state.storageError);
  const {
    isHydrated,
    isLocked,
    appLockEnabled,
    isAuthenticating,
    authError,
    enrollmentChangedDetected,
    unlock,
    initialize,
    onAppStateChange,
    dismissEnrollmentWarning,
  } = useBiometricAuthStore();

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    if (!isHydrated || (appLockEnabled && isLocked)) return;
    if (!conversationsHydrated) {
      void hydrateConversationStore();
    }
    if (!memoriesHydrated || memoryStorageError) {
      void hydrateMemoryStore();
    }
  }, [
    isHydrated,
    appLockEnabled,
    isLocked,
    conversationsHydrated,
    memoriesHydrated,
    memoryStorageError,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      onAppStateChange(nextState);
    });
    return () => {
      subscription.remove();
    };
  }, [onAppStateChange]);

  // If not hydrated yet or app lock is disabled, render content
  if (!isHydrated || ((!appLockEnabled || !isLocked) && !conversationsHydrated)) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accentPrimary} />
      </View>
    );
  }

  if (!appLockEnabled || !isLocked) {
    return <>{children}</>;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        {/* Shield / Biometric icon */}
        <View
          style={[
            styles.iconWrapper,
            {
              backgroundColor: theme.accentSoft,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          <AppIcon name="shield" size={44} color={theme.accentPrimary} />
        </View>

        <Text style={[styles.title, { color: theme.textPrimary }]}>App Locked</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Authentication required to access conversations, memories, and private settings.
        </Text>

        {enrollmentChangedDetected && (
          <View
            style={[
              styles.warningCard,
              {
                backgroundColor: theme.dangerSoft,
                borderColor: theme.accentDanger,
              },
            ]}
          >
            <View style={styles.warningHeader}>
              <AppIcon name="alert" size={18} color={theme.accentDanger} />
              <Text style={[styles.warningTitle, { color: theme.accentDanger }]}>
                Security Notice
              </Text>
            </View>
            <Text style={[styles.warningText, { color: theme.textSecondary }]}>
              Biometric enrollment was modified in Android settings. Cryptographic keys were protected.
            </Text>
            <TouchableOpacity
              style={[styles.warningButton, { backgroundColor: theme.accentDanger }]}
              onPress={dismissEnrollmentWarning}
              accessibilityRole="button"
              accessibilityLabel="Verify and re-arm cryptographic key"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.warningButtonText}>Verify & Re-arm Key</Text>
            </TouchableOpacity>
          </View>
        )}

        {authError && !enrollmentChangedDetected && (
          <View
            style={[
              styles.errorCard,
              {
                backgroundColor: theme.dangerSoft,
                borderColor: theme.accentDanger,
              },
            ]}
          >
            <Text style={[styles.errorText, { color: theme.accentDanger }]}>{authError}</Text>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.unlockButton,
            {
              backgroundColor: theme.accentPrimary,
              opacity: isAuthenticating ? 0.7 : 1,
            },
          ]}
          onPress={() => unlock()}
          accessibilityRole="button"
          accessibilityLabel="Unlock with biometrics"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          disabled={isAuthenticating}
          activeOpacity={0.8}
        >
          {isAuthenticating ? (
            <ActivityIndicator size="small" color={theme.primaryActionText} />
          ) : (
            <View style={styles.buttonInner}>
              <AppIcon name="shield" size={18} color={theme.primaryActionText} />
              <Text style={[styles.unlockButtonText, { color: theme.primaryActionText }]}>Unlock with Biometrics</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  content: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
  },
  iconWrapper: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    ...Typography.screenTitle,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 28,
  },
  warningCard: {
    width: '100%',
    padding: 16,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginBottom: 20,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  warningTitle: {
    ...Typography.sectionTitle,
    fontWeight: '700',
  },
  warningText: {
    ...Typography.secondary,
    lineHeight: 18,
    marginBottom: 12,
  },
  warningButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: DesignTokens.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningButtonText: {
    ...Typography.smallMeta,
    color: DesignTokens.colors.white,
    fontWeight: '600',
  },
  errorCard: {
    width: '100%',
    padding: 12,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    marginBottom: 20,
  },
  errorText: {
    ...Typography.secondary,
    textAlign: 'center',
    fontWeight: '500',
  },
  unlockButton: {
    width: '100%',
    minHeight: 48,
    paddingVertical: 14,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unlockButtonText: {
    ...Typography.bodyMedium,
    color: DesignTokens.colors.white,
    fontWeight: '600',
  },
});
