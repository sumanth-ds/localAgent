import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  BackHandler,
  ToastAndroid,
  Platform,
  AppState,
  Keyboard,
  PanResponder,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/HomeScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { ModernBottomNav, type MainTabType } from '../components/ModernBottomNav';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useTheme } from '../../constants/DesignTokens';
import ExpoVoiceService from '../../../modules/expo-voice-service/src';
import { WakeWordEngine } from '../../engine/voice/WakeWordEngine';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { AppLockGate } from '../components/AppLockGate';
import { useBiometricAuthStore } from '../../state/useBiometricAuthStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';

const overlayOrchestrator = new AIOrchestrator();

const TABS: MainTabType[] = ['chat', 'voice', 'settings'];

export const AppNavigator: React.FC = () => {
  const { width: screenWidth } = useWindowDimensions();
  const [activeTab, setActiveTab] = useState<MainTabType>('chat');
  const [assistantInvocationKey, setAssistantInvocationKey] = useState(0);
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [wakeInvocationKey, setWakeInvocationKey] = useState(0);
  const [wakeDetectorActive, setWakeDetectorActive] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const activeTabIndexRef = useRef(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const panStartOffset = useRef(0);

  const keyboardVisibleRef = useRef(keyboardVisible);
  keyboardVisibleRef.current = keyboardVisible;

  const screenWidthRef = useRef(screenWidth);
  screenWidthRef.current = screenWidth;

  const animateToTab = useCallback(
    (index: number, velocity?: number) => {
      const clampedIndex = Math.max(0, Math.min(TABS.length - 1, index));
      activeTabIndexRef.current = clampedIndex;
      setActiveTab(TABS[clampedIndex]);

      Animated.spring(translateX, {
        toValue: -clampedIndex * screenWidthRef.current,
        velocity: velocity ? -velocity : undefined,
        tension: 68,
        friction: 12,
        useNativeDriver: true,
      }).start();
    },
    [translateX]
  );

  const handleTabChange = useCallback(
    (tab: MainTabType) => {
      const index = TABS.indexOf(tab);
      if (index !== -1) {
        animateToTab(index);
      }
    },
    [animateToTab]
  );

  useEffect(() => {
    const index = TABS.indexOf(activeTab);
    activeTabIndexRef.current = index;
    translateX.setValue(-index * screenWidth);
  }, [screenWidth]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (keyboardVisibleRef.current) return false;
        const { dx, dy } = gestureState;
        // Require clear horizontal intent: at least 18px horizontal and 1.6x vertical
        return Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.6;
      },
      onPanResponderGrant: () => {
        const width = screenWidthRef.current;
        panStartOffset.current = -activeTabIndexRef.current * width;
        translateX.stopAnimation();
      },
      onPanResponderMove: (_, gestureState) => {
        const width = screenWidthRef.current;
        let newOffset = panStartOffset.current + gestureState.dx;
        const maxOffset = 0;
        const minOffset = -(TABS.length - 1) * width;
        // Subtle resistance beyond boundaries
        if (newOffset > maxOffset) {
          newOffset = maxOffset + (newOffset - maxOffset) * 0.25;
        } else if (newOffset < minOffset) {
          newOffset = minOffset + (newOffset - minOffset) * 0.25;
        }
        translateX.setValue(newOffset);
      },
      onPanResponderRelease: (_, gestureState) => {
        if (keyboardVisibleRef.current) return;
        const width = screenWidthRef.current;
        const { dx, vx } = gestureState;
        const currentIndex = activeTabIndexRef.current;
        let targetIndex = currentIndex;

        if (dx < -width * 0.2 || (dx < -30 && vx < -0.35)) {
          // Swipe Left -> next tab
          if (currentIndex < TABS.length - 1) {
            targetIndex = currentIndex + 1;
          }
        } else if (dx > width * 0.2 || (dx > 30 && vx > 0.35)) {
          // Swipe Right -> previous tab
          if (currentIndex > 0) {
            targetIndex = currentIndex - 1;
          }
        }
        animateToTab(targetIndex, vx);
      },
      onPanResponderTerminate: () => {
        animateToTab(activeTabIndexRef.current);
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  const wakeEngineRef = useRef<WakeWordEngine | null>(null);
  const isOnboarded = useSettingsStore((s) => s.isOnboarded);
  const wakeWordEnabled = useSettingsStore((s) => s.config.wakeWordEnabled);
  const theme = useTheme();
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      if (Platform.OS === 'ios') {
        Keyboard.scheduleLayoutAnimation(event);
      }
      setKeyboardHeight(event.endCoordinates.height);
      setKeyboardVisible(true);
    });
    const hide = Keyboard.addListener('keyboardDidHide', (event) => {
      if (Platform.OS === 'ios') {
        Keyboard.scheduleLayoutAnimation(event);
      }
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

  useEffect(() => {
    if (!wakeWordEnabled || !isOnboarded) {
      setWakeDetectorActive(false);
      void wakeEngineRef.current?.stopListening();
      wakeEngineRef.current = null;
      return;
    }
    const engine = new WakeWordEngine(
      (telemetry) => {
        setWakeDetectorActive(false);
        // Log local wake word detection event to Privacy Audit Log
        usePrivacyAuditStore.getState().logEvent(
          'WAKE_WORD',
          `Wake phrase "Hey Agent" verified locally (Latency: ${telemetry?.latencyMs ?? 0}ms, Noise: ${telemetry?.noiseProfile ?? 'NORMAL'}, Confidence: ${Math.round((telemetry?.confidence ?? 1) * 100)}%)`,
          'Sherpa-ONNX Wake Detection'
        );
        // Immediately switch tab to voice mode page (exclusive wake activation)
        handleTabChange('voice');
        if (AppState.currentState === 'active') {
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
    let lastArmTime = 0;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !wakeWordEnabled || !isOnboarded) return;
      const now = Date.now();
      if (now - lastArmTime < 2500) return;
      lastArmTime = now;
      const status = useVoiceSessionStore.getState().status;
      if (status !== 'IDLE' && status !== 'ERROR') return;
      void armWakeDetector();
    });
    return () => subscription.remove();
  }, [wakeWordEnabled, isOnboarded, armWakeDetector]);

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
    height: '100%',
  },
});
