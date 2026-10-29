import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/presentation/navigation/AppNavigator';
import { RuntimeFactory } from './src/engine/ai/RuntimeFactory';
import { useModelStore } from './src/state/useModelStore';
import { useLLMHealthStore } from './src/state/useLLMHealthStore';

export default function App() {
  useEffect(() => {
    // Eagerly initialize on-device local LLM in background on startup
    const runtime = RuntimeFactory.getRuntime();
    runtime.initialize().then((ready) => {
      if (ready) {
        useModelStore.getState().setModelLoaded(true);
        useLLMHealthStore.setState({
          modelStatus: 'Ready',
          modelAvailability: 'Installed',
          runtimeInitialized: true,
          lastError: null,
        });
        console.log('[App] On-device local LLM ready for offline inference');
      }
    }).catch((err) => {
      console.warn('[App] LLM background init error:', err);
    });
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AppNavigator />
    </SafeAreaProvider>
  );
}
