import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/HomeScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { ModernBottomNav, type MainTabType } from '../components/ModernBottomNav';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useTheme } from '../../constants/DesignTokens';

export const AppNavigator: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTabType>('chat');
  const { isOnboarded } = useSettingsStore();
  const theme = useTheme();

  if (!isOnboarded) {
    return <OnboardingScreen />;
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'chat':
        return <ChatScreen />;
      case 'voice':
        return <HomeScreen />;
      case 'history':
        return <HistoryScreen onSelectConversation={() => setActiveTab('chat')} />;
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
