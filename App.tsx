import React, { useEffect } from 'react';
import { StatusBar as RNStatusBar, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/presentation/navigation/AppNavigator';
import { AvailableModels } from './src/constants/ModelCatalog';
import { useModelStore } from './src/state/useModelStore';
import { useLLMHealthStore } from './src/state/useLLMHealthStore';
import { settingsHydration } from './src/state/useSettingsStore';
import { useTheme } from './src/constants/DesignTokens';
import { initializeNetworkActivityTracking } from './src/engine/ai/NetworkActivityTracker';
import { downloadManager } from './src/engine/downloads/DownloadManager';
import { modelDownloader } from './src/engine/ai/ModelDownloader';

export default function App() {
  const theme = useTheme();

  useEffect(() => {
    // Ensure native status bar contrast matches the theme
    RNStatusBar.setBarStyle?.(theme.isDark ? 'light-content' : 'dark-content', true);
  }, [theme.isDark]);

  useEffect(() => {
    // Initialize network activity tracking
    initializeNetworkActivityTracking().catch((err) => {
      console.warn('[App] Network activity tracking init error:', err);
    });

    // Restore background downloads first so interrupted model transfers can be
    // finalized, then load the selected model if its file exists.
    settingsHydration
      .then(async () => {
        await downloadManager.hydrate();
        await modelDownloader.recoverPendingDownloads();
        return useModelStore.getState().hydrateActiveModel();
      })
      .then(async (modelId) => {
        const model = AvailableModels.find((item) => item.id === modelId) || AvailableModels[0];
        const ready = await useLLMHealthStore.getState().loadModel(model.name, model.id);
        useModelStore.getState().setModelLoaded(ready);
        if (ready) console.log('[App] On-device local LLM ready for offline inference');
      })
      .catch((err) => {
        console.warn('[App] LLM background init error:', err);
      });
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <AppNavigator />
    </SafeAreaProvider>
  );
}
