import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, BackHandler, ToastAndroid, Platform, AppState } from 'react-native';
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

export const AppNavigator: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTabType>('chat');
  const [assistantInvocationKey, setAssistantInvocationKey] = useState(0);
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const { isOnboarded } = useSettingsStore();
  const theme = useTheme();
  const lastBackPressRef = useRef(0);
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
    return () => subscription.remove();
  }, []);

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
        return <ChatScreen />;
      case 'voice':
        return <HomeScreen assistantInvocationKey={assistantInvocationKey} assistantTranscript={assistantTranscript} onAssistantInvocationHandled={clearAssistantInvocation} />;
      case 'settings':
        return <SettingsScreen />;
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <View style={styles.screenContainer}>{renderScreen()}</View>
      <ModernBottomNav activeTab={activeTab} onTabChange={setActiveTab} />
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
