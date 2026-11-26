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
  Easing,
  AccessibilityInfo,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../../features/voice';
import { ChatScreen } from '../../features/chat';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useTheme, DesignTokens } from '../../shared/theme';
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
  const transitionAnim = useRef(new Animated.Value(0)).current;
  const activeTabRef = useRef<MainTab>('chat');
  const isTransitioningRef = useRef(false);

  const isOnboarded = useSettingsStore((s) => s.isOnboarded);
  const theme = useTheme();
  const lastBackPressRef = useRef(0);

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
      if (index < 0 || tab === activeTabRef.current || isTransitioningRef.current) return;

      if (activeTabRef.current === 'chat') {
        Keyboard.dismiss();
        setKeyboardVisible(false);
      }

      setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
      activeTabRef.current = tab;
      setActiveTab(tab);

      if (reduceMotion) {
        transitionAnim.setValue(index);
        return;
      }

      isTransitioningRef.current = true;
      Animated.timing(transitionAnim, {
        toValue: index,
        duration: 220,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }).start(() => {
        isTransitioningRef.current = false;
      });
    },
    [reduceMotion, transitionAnim]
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

  if (!isOnboarded) {
    return <OnboardingScreen />;
  }

  const rootBackgroundColor =
    activeTab === 'voice' && theme.isDark
      ? DesignTokens.orb.palette.navyMidnight
      : theme.background;

  const chatStyle = {
    opacity: transitionAnim.interpolate({
      inputRange: [0, 1, 2],
      outputRange: [1, 0, 0],
    }),
    transform: [
      {
        translateX: transitionAnim.interpolate({
          inputRange: [0, 1, 2],
          outputRange: [0, -screenWidth * 0.25, -screenWidth * 0.25],
        }),
      },
    ],
  };

  const voiceStyle = {
    opacity: transitionAnim.interpolate({
      inputRange: [0, 1, 2],
      outputRange: [0, 1, 0],
    }),
    transform: [
      {
        translateX: transitionAnim.interpolate({
          inputRange: [0, 1, 2],
          outputRange: [screenWidth * 0.25, 0, -screenWidth * 0.25],
        }),
      },
    ],
  };

  const settingsStyle = {
    opacity: transitionAnim.interpolate({
      inputRange: [0, 1, 2],
      outputRange: [0, 0, 1],
    }),
    transform: [
      {
        translateX: transitionAnim.interpolate({
          inputRange: [0, 1, 2],
          outputRange: [screenWidth * 0.25, screenWidth * 0.25, 0],
        }),
      },
    ],
  };

  return (
    <AppLockGate>
      <SafeAreaView
        style={[styles.container, { backgroundColor: rootBackgroundColor }]}
        edges={['top', 'left', 'right']}
      >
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
