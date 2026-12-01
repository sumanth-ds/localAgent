import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  BackHandler,
  ToastAndroid,
  Platform,
  AppState,
  Keyboard,
  AccessibilityInfo,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../../features/voice';
import { ChatScreen } from '../../features/chat';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useTheme } from '../../shared/theme';
import { OverlayCoordinatorService } from '../../features/voice/services/OverlayCoordinatorService';
import { AppLockGate } from '../components/AppLockGate';
import { Logger } from '../../engine/diagnostics/Logger';
import { AudioPlaybackCoordinator } from '../../engine/voice/AudioPlaybackCoordinator';

type MainTab = 'chat' | 'voice' | 'settings';
const MAIN_TABS: readonly MainTab[] = ['chat', 'voice', 'settings'];

export const AppNavigator: React.FC = () => {
  const [assistantInvocationKey, setAssistantInvocationKey] = useState(0);
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [activeTab, setActiveTab] = useState<MainTab>('chat');
  const [mountedTabs, setMountedTabs] = useState<Record<MainTab, boolean>>({
    chat: true,
    voice: false,
    settings: false,
  });
  const [reduceMotion, setReduceMotion] = useState(false);
  const { width: screenWidth } = useWindowDimensions();
  const transitionAnim = useSharedValue(0);
  const gestureStartIndex = useSharedValue(0);
  const activeTabRef = useRef<MainTab>('chat');

  const isOnboarded = useSettingsStore((s) => s.isOnboarded);
  const theme = useTheme();
  const lastBackPressRef = useRef(0);

  const TAB_SPRING_CONFIG = useMemo(
    () => ({
      damping: 24,
      stiffness: 260,
      mass: 0.9,
      overshootClamping: true,
    }),
    []
  );

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  const handleTabChange = useCallback(
    (tab: MainTab) => {
      const index = MAIN_TABS.indexOf(tab);
      if (index < 0 || tab === activeTabRef.current) return;

      if (activeTabRef.current === 'chat') {
        Keyboard.dismiss();
        setKeyboardVisible(false);
      }

      setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
      activeTabRef.current = tab;
      setActiveTab(tab);

      if (reduceMotion) {
        transitionAnim.value = index;
        return;
      }

      // Interruptible UI-thread spring: never locks taps during an active transition
      transitionAnim.value = withSpring(index, TAB_SPRING_CONFIG);
    },
    [TAB_SPRING_CONFIG, reduceMotion, transitionAnim]
  );

  const tabSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!reduceMotion)
        .activeOffsetX([-24, 24])
        .failOffsetY([-14, 14])
        .onStart(() => {
          gestureStartIndex.value = MAIN_TABS.indexOf(activeTabRef.current);
        })
        .onUpdate((event) => {
          // Do not intercept left-edge swipe reserved for the Chat history drawer
          if (gestureStartIndex.value === 0 && event.translationX > 0) {
            return;
          }
          const delta = -event.translationX / Math.max(1, screenWidth);
          const next = Math.max(0, Math.min(MAIN_TABS.length - 1, gestureStartIndex.value + delta));
          transitionAnim.value = next;
        })
        .onEnd((event) => {
          const baseIndex = gestureStartIndex.value;
          if (baseIndex === 0 && event.translationX > 0) {
            return;
          }
          const projected =
            baseIndex + (-event.translationX - event.velocityX * 0.12) / Math.max(1, screenWidth);
          const targetIndex = Math.max(
            0,
            Math.min(MAIN_TABS.length - 1, Math.round(projected))
          );
          const targetTab = MAIN_TABS[targetIndex];
          if (targetTab && targetTab !== activeTabRef.current) {
            runOnJS(handleTabChange)(targetTab);
          } else {
            transitionAnim.value = withSpring(baseIndex, TAB_SPRING_CONFIG);
          }
        }),
    [TAB_SPRING_CONFIG, gestureStartIndex, handleTabChange, reduceMotion, screenWidth, transitionAnim]
  );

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
      } else if (state === 'background') {
        void AudioPlaybackCoordinator.getInstance().stop();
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
    const overlayService = OverlayCoordinatorService.getInstance();
    const consumeInvocation = () => {
      try {
        const result = overlayService.consumeAssistantInvocation();
        if (result?.invoked) {
          handleTabChange('voice');
          setAssistantTranscript(result.transcript || '');
          setAssistantInvocationKey((key) => key + 1);
        }
      } catch (err) {
        Logger.warn('AppNavigator', 'Failed to consume assistant invocation', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };
    consumeInvocation();
    overlayService.start();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') consumeInvocation();
    });
    const invocationSubscription = overlayService.addAssistantInvocationListener(consumeInvocation);

    return () => {
      subscription.remove();
      invocationSubscription.remove();
      overlayService.stop();
    };
  }, [handleTabChange]);

  useEffect(() => {
    const onBackPress = () => {
      // 1. If currently on Voice or Settings, return to Chat
      if (activeTab !== 'chat') {
        handleTabChange('chat');
        return true;
      }

      // 2. If already on root Chat screen, double tap within 2 seconds to exit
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

  const chatStyle = useAnimatedStyle(() => ({
    opacity: interpolate(transitionAnim.value, [0, 1, 2], [1, 0, 0], Extrapolation.CLAMP),
    transform: [
      {
        translateX: interpolate(
          transitionAnim.value,
          [0, 1, 2],
          [0, -screenWidth * 0.25, -screenWidth * 0.25],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const voiceStyle = useAnimatedStyle(() => ({
    opacity: interpolate(transitionAnim.value, [0, 1, 2], [0, 1, 0], Extrapolation.CLAMP),
    transform: [
      {
        translateX: interpolate(
          transitionAnim.value,
          [0, 1, 2],
          [screenWidth * 0.25, 0, -screenWidth * 0.25],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const settingsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(transitionAnim.value, [0, 1, 2], [0, 0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateX: interpolate(
          transitionAnim.value,
          [0, 1, 2],
          [screenWidth * 0.25, screenWidth * 0.25, 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  if (!isOnboarded) {
    return <OnboardingScreen />;
  }

  const rootBackgroundColor = theme.background;

  return (
    <AppLockGate>
      <SafeAreaView
        style={[styles.container, { backgroundColor: rootBackgroundColor }]}
        edges={['top', 'left', 'right']}
      >
        <GestureDetector gesture={tabSwipeGesture}>
          <View style={styles.screenContainer}>
          <Animated.View
            style={[styles.screen, chatStyle]}
            pointerEvents={activeTab === 'chat' ? 'auto' : 'none'}
            accessibilityElementsHidden={activeTab !== 'chat'}
            importantForAccessibility={activeTab === 'chat' ? 'auto' : 'no-hide-descendants'}
          >
            <ChatScreen
              keyboardVisible={keyboardVisible}
              keyboardHeight={keyboardHeight}
              onKeyboardVisibilityChange={setKeyboardVisible}
              activeTab={activeTab}
              onTabChange={handleTabChange}
            />
          </Animated.View>

          {mountedTabs.voice && (
            <Animated.View
              style={[styles.screen, voiceStyle]}
              pointerEvents={activeTab === 'voice' ? 'auto' : 'none'}
              accessibilityElementsHidden={activeTab !== 'voice'}
              importantForAccessibility={activeTab === 'voice' ? 'auto' : 'no-hide-descendants'}
            >
              <HomeScreen
                active={activeTab === 'voice'}
                assistantInvocationKey={assistantInvocationKey}
                assistantTranscript={assistantTranscript}
                onAssistantInvocationHandled={clearAssistantInvocation}
                onBackToChat={() => handleTabChange('chat')}
              />
            </Animated.View>
          )}

          {mountedTabs.settings && (
            <Animated.View
              style={[styles.screen, settingsStyle]}
              pointerEvents={activeTab === 'settings' ? 'auto' : 'none'}
              accessibilityElementsHidden={activeTab !== 'settings'}
              importantForAccessibility={activeTab === 'settings' ? 'auto' : 'no-hide-descendants'}
            >
              <SettingsScreen onBackToChat={() => handleTabChange('chat')} />
            </Animated.View>
          )}
          </View>
        </GestureDetector>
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
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});
