import React, { useEffect } from 'react';
import { NativeModules, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { AppNavigator } from './src/presentation/navigation/AppNavigator';
import { LocalErrorBoundary } from './src/presentation/components/LocalErrorBoundary';
import { AvailableModels } from './src/constants/ModelCatalog';
import { useModelStore } from './src/state/useModelStore';
import { useLLMHealthStore } from './src/state/useLLMHealthStore';
import { settingsHydration, useSettingsStore } from './src/state/useSettingsStore';
import { useTheme } from './src/shared/theme';
import { initializeNetworkActivityTracking } from './src/engine/ai/NetworkActivityTracker';
import { downloadManager } from './src/engine/downloads/DownloadManager';
import { modelDownloader } from './src/engine/ai/ModelDownloader';
import { Logger } from './src/engine/diagnostics/Logger';
import { LocalCrashReporter } from './src/engine/diagnostics/LocalCrashReporter';
import { initializeGlobalAssistantBridge } from './src/services/GlobalAssistantBridge';
import { restartApp } from './src/utils/AppRestartService';

// Register headless Global Assistant bridge immediately on JS bundle evaluation
// so background ReactHost warmup works even when MainActivity is not mounted.
setTimeout(() => {
  initializeGlobalAssistantBridge();
}, 0);

export default function App() {
  const theme = useTheme();

  useEffect(() => {
    // Initialize global offline crash hooks (AUDIT-OBS-004)
    LocalCrashReporter.getInstance().initializeGlobalHandlers();
    return initializeGlobalAssistantBridge();
  }, []);

  useEffect(() => {
    // Initialize network activity tracking
    initializeNetworkActivityTracking().catch((err) => {
      Logger.warn('App', 'Network activity tracking init error', {
        error: err instanceof Error ? err.message : String(err),
      });
    });

    // Restore background downloads first so interrupted model transfers can be
    // finalized, then load the selected model if its file exists.
    settingsHydration
      .then(async () => {
        if (Platform.OS === 'android') {
          const dictationMod = NativeModules.DictationNativeModule as
            | {
                isAlwaysShowFloatingMic?: () => Promise<boolean>;
                showFloatingBubble?: () => Promise<boolean>;
                setLanguage?: (lang: string) => Promise<boolean>;
              }
            | undefined;
          const savedLang = useSettingsStore.getState().config.speechRecognitionLanguage;
          if (savedLang) {
            await dictationMod?.setLanguage?.(savedLang).catch(() => false);
          }
          const alwaysShow = await dictationMod?.isAlwaysShowFloatingMic?.().catch(() => false);
          if (alwaysShow) {
            await dictationMod?.showFloatingBubble?.().catch(() => false);
          }
        }
        await downloadManager.hydrate();
        await modelDownloader.recoverPendingDownloads();
        return useModelStore.getState().hydrateActiveModel();
      })
      .then(async (modelId) => {
        const model = AvailableModels.find((item) => item.id === modelId) || AvailableModels[0];
        const ready = await useLLMHealthStore.getState().loadModel(model.name, model.id);
        useModelStore.getState().setModelLoaded(ready);
        if (ready) {
          Logger.info('App', 'On-device local LLM ready for offline inference', {
            modelName: model.name,
            modelId: model.id,
          });
        }
      })
      .catch((err) => {
        Logger.warn('App', 'LLM background init error', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <StatusBar style={theme.isDark ? 'light' : 'dark'} />
          <LocalErrorBoundary onReset={() => void restartApp()}>
            <AppNavigator />
          </LocalErrorBoundary>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
