import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, StyleSheet, BackHandler, ToastAndroid, Platform, AppState, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/HomeScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { ModernBottomNav, type MainTabType } from '../components/ModernBottomNav';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useTheme } from '../../constants/DesignTokens';
import ExpoVoiceService from '../../../modules/expo-voice-service/src';
import { WakeWordEngine } from '../../engine/voice/WakeWordEngine';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';

export const AppNavigator: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTabType>('chat');
  const [assistantInvocationKey, setAssistantInvocationKey] = useState(0);
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [wakeInvocationKey, setWakeInvocationKey] = useState(0);
  const [wakeDetectorActive, setWakeDetectorActive] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const wakeEngineRef = useRef<WakeWordEngine | null>(null);
  const isOnboarded = useSettingsStore((s) => s.isOnboarded);
  const wakeWordEnabled = useSettingsStore((s) => s.config.wakeWordEnabled);
  const theme = useTheme();
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      Keyboard.scheduleLayoutAnimation(event);
      setKeyboardHeight(event.endCoordinates.height);
      setKeyboardVisible(true);
    });
    const hide = Keyboard.addListener('keyboardDidHide', (event) => {
      Keyboard.scheduleLayoutAnimation(event);
      setKeyboardHeight(0);
      setKeyboardVisible(false);
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const visible = Keyboard.isVisible();
        setKeyboardVisible(visible);
      }
    });
    return () => {
      show.remove();
      hide.remove();
      appState.remove();
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'chat') setKeyboardVisible(false);
  }, [activeTab]);
  const clearAssistantInvocation = () => {
    setAssistantTranscript('');
    setAssistantInvocationKey(0);
  };

  useEffect(() => {
    const consumeInvocation = () => {
      try {
        const result = ExpoVoiceService?.consumeAssistantInvocation?.();
        if (result?.invoked) {
          setActiveTab('voice');
          setAssistantTranscript(result.transcript || '');
          setAssistantInvocationKey((key) => key + 1);
        }
      } catch {}
    };
    consumeInvocation();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') consumeInvocation();
    });
    const invocationSubscription = ExpoVoiceService?.addListener('onAssistantInvocation', consumeInvocation);
    return () => {
      subscription.remove();
      invocationSubscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (!wakeWordEnabled || !isOnboarded) {
      setWakeDetectorActive(false);
      void wakeEngineRef.current?.stopListening();
      wakeEngineRef.current = null;
      return;
    }
    const engine = new WakeWordEngine(
      () => {
        setWakeDetectorActive(false);
        // Don't steal focus from the current app. A quiet notification is shown
        // by Android when the wake phrase was heard while this app was backgrounded.
        if (AppState.currentState === 'active') {
          setActiveTab('voice');
          setWakeInvocationKey((key) => key + 1);
        }
      },
      () => setWakeDetectorActive(false),
      (message) => {
        setWakeDetectorActive(false);
        const currentStatus = useVoiceSessionStore.getState().status;
        if (currentStatus === 'LISTENING' || currentStatus === 'THINKING' || currentStatus === 'SPEAKING') {
          useVoiceSessionStore.getState().setError(message);
          useVoiceSessionStore.getState().setStreamingResponse(message);
        }
      },
      () => setWakeDetectorActive(true),
    );
    wakeEngineRef.current = engine;
    void engine.startListening();
    return () => {
      setWakeDetectorActive(false);
      void engine.stopListening();
      if (wakeEngineRef.current === engine) wakeEngineRef.current = null;
    };
  }, [wakeWordEnabled, isOnboarded]);

  const armWakeDetector = useCallback(async () => {
    const active = await wakeEngineRef.current?.ensureListening();
    setWakeDetectorActive(Boolean(active));
    return Boolean(active);
  }, []);
  const pauseWakeDetector = async () => {
    await wakeEngineRef.current?.pauseListening();
    setWakeDetectorActive(false);
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !wakeWordEnabled || !isOnboarded) return;
      const status = useVoiceSessionStore.getState().status;
      if (status !== 'IDLE' && status !== 'ERROR') return;
      void armWakeDetector();
    });
    return () => subscription.remove();
  }, [wakeWordEnabled, isOnboarded, armWakeDetector]);

  useEffect(() => {
    const onBackPress = () => {
      // 1. If currently on Voice or Settings tab, return to Chat tab
      if (activeTab !== 'chat') {
        setActiveTab('chat');
        return true;
      }

      // 2. If already on root Chat tab, double tap within 2 seconds to exit
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }

      lastBackPressRef.current = now;
      if (Platform.OS === 'android') {
        ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
      }
      return true;
    };

    const backSubscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backSubscription.remove();
  }, [activeTab]);

  if (!isOnboarded) {
    return <OnboardingScreen />;
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'chat':
        return <ChatScreen
          keyboardVisible={keyboardVisible}
          keyboardHeight={keyboardHeight}
          onKeyboardVisibilityChange={setKeyboardVisible}
        />;
      case 'voice':
        return <HomeScreen assistantInvocationKey={assistantInvocationKey} assistantTranscript={assistantTranscript} onAssistantInvocationHandled={clearAssistantInvocation} wakeInvocationKey={wakeInvocationKey} wakeDetectorActive={wakeDetectorActive} onArmWakeDetector={armWakeDetector} onPauseWakeDetector={pauseWakeDetector} />;
      case 'settings':
        return <SettingsScreen />;
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <View style={styles.screenContainer}>{renderScreen()}</View>
      <ModernBottomNav activeTab={activeTab} onTabChange={setActiveTab} visible={!keyboardVisible} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
  },
});
