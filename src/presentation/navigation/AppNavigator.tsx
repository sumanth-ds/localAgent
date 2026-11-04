import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  BackHandler,
  ToastAndroid,
  Platform,
  AppState,
  Keyboard,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../../features/voice';
import { ChatScreen } from '../../features/chat';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useTheme } from '../../shared/theme';
import ExpoVoiceService from '../../../modules/expo-voice-service/src';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { AppLockGate } from '../components/AppLockGate';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import { useSwipeNavigation } from './useSwipeNavigation';

const overlayOrchestrator = new AIOrchestrator();

export const AppNavigator: React.FC = () => {
  const [assistantInvocationKey, setAssistantInvocationKey] = useState(0);
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [wakeInvocationKey] = useState(0);
  const [wakeDetectorActive] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const {
    activeTab,
    handleTabChange,
    translateX,
    panResponder,
    screenWidth,
  } = useSwipeNavigation({
    initialTab: 'chat',
    keyboardVisible,
  });

  const isOnboarded = useSettingsStore((s) => s.isOnboarded);
  const theme = useTheme();
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates.height);
      setKeyboardVisible(true);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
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
          handleTabChange('voice');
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
    const overlaySubscription = ExpoVoiceService?.addListener?.('onOverlayQuery', async ({ query }: { query: string }) => {
      try {
        console.log('[AppNavigator] Overlay query received for local AI execution:', query);
        if (useBiometricAuthStore.getState().isLocked) {
          await ExpoVoiceService?.sendOverlayResponse?.('The app is locked with biometric security. Please unlock the app first.');
          return;
        }
        const reply = await overlayOrchestrator.processUtterance(query, true, true);
        await ExpoVoiceService?.sendOverlayResponse?.(reply);
      } catch (err: any) {
        console.error('[AppNavigator] Overlay model inference failed:', err);
        await ExpoVoiceService?.sendOverlayResponse?.('Sorry, could not process that request.');
      }
    });

    return () => {
      subscription.remove();
      invocationSubscription?.remove();
      overlaySubscription?.remove();
    };
  }, [handleTabChange]);

  const armWakeDetector = useCallback(async () => false, []);
  const pauseWakeDetector = useCallback(async () => {}, []);

  useEffect(() => {
    const onBackPress = () => {
      // 1. If currently on Voice or Settings tab, smoothly animate back to Chat tab
      if (activeTab !== 'chat') {
        handleTabChange('chat');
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
  }, [activeTab, handleTabChange]);

  if (!isOnboarded) {
    return <OnboardingScreen />;
  }

  return (
    <AppLockGate>
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
        <View style={styles.screenContainer} {...panResponder.panHandlers}>
          <Animated.View
            style={[
              styles.animatedTrack,
              {
                width: screenWidth * 3,
                transform: [{ translateX }],
              },
            ]}
          >
            <View style={[styles.tabScreen, { width: screenWidth }]}>
              <ChatScreen
                keyboardVisible={keyboardVisible}
                keyboardHeight={keyboardHeight}
                onKeyboardVisibilityChange={setKeyboardVisible}
                activeTab={activeTab}
                onTabChange={handleTabChange}
              />
            </View>
            <View style={[styles.tabScreen, { width: screenWidth }]}>
              <HomeScreen
                active={activeTab === 'voice'}
                assistantInvocationKey={assistantInvocationKey}
                assistantTranscript={assistantTranscript}
                onAssistantInvocationHandled={clearAssistantInvocation}
                wakeInvocationKey={wakeInvocationKey}
                wakeDetectorActive={wakeDetectorActive}
                onArmWakeDetector={armWakeDetector}
                onPauseWakeDetector={pauseWakeDetector}
                onTabChange={handleTabChange}
              />
            </View>
            <View style={[styles.tabScreen, { width: screenWidth }]}>
              <SettingsScreen onBackToChat={() => handleTabChange('chat')} />
            </View>
          </Animated.View>
        </View>
      </SafeAreaView>
    </AppLockGate>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  animatedTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  tabScreen: {
    flex: 1,
  },
});
