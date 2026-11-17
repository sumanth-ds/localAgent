import React, { useState, useEffect, useRef } from 'react';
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
import { OverlayCoordinatorService } from '../../features/voice/services/OverlayCoordinatorService';
import { AppLockGate } from '../components/AppLockGate';
import { useSwipeNavigation } from './useSwipeNavigation';
import { Logger } from '../../engine/diagnostics/Logger';

export const AppNavigator: React.FC = () => {
  const [assistantInvocationKey, setAssistantInvocationKey] = useState(0);
  const [assistantTranscript, setAssistantTranscript] = useState('');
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
